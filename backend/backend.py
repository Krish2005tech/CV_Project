"""
FastAPI Backend — Video to PDF CV Pipeline
==========================================
Wraps the pipeline from github.com/Krish2005tech/CV_Project
Exposes REST endpoints consumed by the React Native app.

Run:
    pip install -r requirements_backend.txt
    uvicorn backend:app --host 0.0.0.0 --port 8000 --reload
"""

import asyncio
import shutil
import time
import traceback
import uuid
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, UploadFile, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from pipeline import PipelineConfig, run_pipeline, PipelineProgress

# ─── App setup ───────────────────────────────────────────────────────────────

app = FastAPI(title="VideoPDF Pipeline API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path("uploads")
OUTPUT_DIR = Path("outputs")
UPLOAD_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)

# In-memory job store  (use Redis in production)
jobs: dict[str, dict] = {}


# ─── Routes ──────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/process")
async def process_video(
    background_tasks: BackgroundTasks,
    video: UploadFile = File(...),
    config: str = Form("{}"),
):
    """Receive video, queue processing job, return job_id immediately."""
    import json

    job_id = str(uuid.uuid4())
    video_path = UPLOAD_DIR / f"{job_id}_{video.filename}"

    # Save upload
    with video_path.open("wb") as f:
        shutil.copyfileobj(video.file, f)

    # Parse config
    try:
        cfg_dict = json.loads(config)
    except Exception:
        cfg_dict = {}

    pipeline_cfg = PipelineConfig(
        video_path=str(video_path),
        output_dir=str(OUTPUT_DIR / job_id),
        pdf_filename="document.pdf",
        extraction_fps=float(cfg_dict.get("extractionFps", 5.0)),
        max_frames=int(cfg_dict.get("maxFrames", 500)),
        weight_sharpness=float(cfg_dict.get("weightSharpness", 0.35)),
        weight_feature_stability=float(cfg_dict.get("weightFeatureStability", 0.25)),
        weight_motion_consistency=float(cfg_dict.get("weightMotionConsistency", 0.20)),
        weight_homography_quality=float(cfg_dict.get("weightHomographyQuality", 0.20)),
        min_sharpness_score=float(cfg_dict.get("minSharpnessScore", 0.15)),
        min_feature_count=int(cfg_dict.get("minFeatureCount", 50)),
        top_k_frames_per_cluster=int(cfg_dict.get("topKFramesPerCluster", 5)),
        deblur_method=cfg_dict.get("deblurMethod", "wiener"),
        pdf_dpi=int(cfg_dict.get("pdfDpi", 150)),
    )

    jobs[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "progress": 0,
        "current_step": "Queued",
        "stats": None,
        "error": None,
        "video_path": str(video_path),
        "output_dir": str(OUTPUT_DIR / job_id),
        "pdf_path": None,
    }

    background_tasks.add_task(_run_job, job_id, pipeline_cfg)
    return {"job_id": job_id}


@app.get("/status/{job_id}")
async def get_status(job_id: str):
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/download/{job_id}")
async def download_pdf(job_id: str):
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["status"] != "done":
        raise HTTPException(status_code=400, detail="PDF not ready yet")
    pdf_path = Path(job["pdf_path"])
    if not pdf_path.exists():
        raise HTTPException(status_code=404, detail="PDF file missing")
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=pdf_path.name,
    )


@app.get("/report/{job_id}")
async def download_report(job_id: str):
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    report_path = Path(job["output_dir"]) / "quality_report.csv"
    if not report_path.exists():
        raise HTTPException(status_code=404, detail="Report not ready")
    return FileResponse(path=str(report_path), media_type="text/csv", filename="quality_report.csv")


@app.post("/cancel/{job_id}")
async def cancel_job(job_id: str):
    job = jobs.get(job_id)
    if job and job["status"] not in ("done", "error"):
        jobs[job_id]["status"] = "error"
        jobs[job_id]["error"] = "Cancelled by user"
    return {"ok": True}


# ─── Background runner ───────────────────────────────────────────────────────

async def _run_job(job_id: str, cfg: "PipelineConfig"):
    """Run the pipeline in a thread and stream progress updates into jobs dict."""

    def on_progress(p: PipelineProgress):
        if job_id not in jobs:
            return
        jobs[job_id].update({
            "status": p.status,
            "progress": p.progress,
            "current_step": p.current_step,
            "stats": p.stats,
        })

    loop = asyncio.get_event_loop()
    try:
        result = await loop.run_in_executor(None, run_pipeline, cfg, on_progress)
        jobs[job_id].update({
            "status": "done",
            "progress": 100,
            "current_step": "Complete",
            "stats": result.stats,
            "pdf_path": result.pdf_path,
        })
    except Exception as exc:
        jobs[job_id].update({
            "status": "error",
            "error": str(exc),
            "current_step": "Failed",
        })
        traceback.print_exc()
    finally:
        # Clean up video upload to save disk space
        vp = Path(jobs[job_id].get("video_path", ""))
        if vp.exists():
            vp.unlink(missing_ok=True)