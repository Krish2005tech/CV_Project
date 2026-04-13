"""
pipeline.py — Video to PDF CV Pipeline
=======================================
Consumed by backend.py via:
    from pipeline import PipelineConfig, run_pipeline, PipelineProgress
"""

from __future__ import annotations

import itertools
import math
import os
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import cv2
import numpy as np
import pandas as pd
from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas as rl_canvas
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks
from scipy.spatial import distance as dist


# ─── Public dataclasses (imported by backend.py) ─────────────────────────────

@dataclass
class PipelineProgress:
    """Passed to the on_progress callback after every major stage."""
    status: str          # "running" | "done" | "error"
    progress: int        # 0–100
    current_step: str
    stats: Optional[Dict[str, Any]] = None


@dataclass
class PipelineResult:
    """Returned by run_pipeline()."""
    pdf_path: str
    stats: Dict[str, Any]


@dataclass
class PipelineConfig:
    # ── I/O ──────────────────────────────────────────────────────────────
    video_path: str = "input_video.mp4"
    output_dir: str = "output"
    pdf_filename: str = "reconstructed_document.pdf"
    save_intermediate: bool = True

    # ── Frame extraction ─────────────────────────────────────────────────
    extraction_fps: float = 15.0
    max_frames: int = 500

    # ── Scoring weights ──────────────────────────────────────────────────
    weight_sharpness: float = 0.35
    weight_feature_stability: float = 0.25
    weight_motion_consistency: float = 0.20
    weight_homography_quality: float = 0.20

    # ── Scoring thresholds ───────────────────────────────────────────────
    min_sharpness_score: float = 0.15
    min_feature_count: int = 50
    max_motion_magnitude: float = 15.0

    # ── Adaptive peak selection ──────────────────────────────────────────
    adaptive_smooth_sigma: float = 3.0
    adaptive_min_peak_distance: int = 20
    adaptive_floor_quantile: float = 0.25
    peak_window_radius: int = 6          # unused — reserved for future windowed scoring
    peak_distance_penalty: float = 0.02  # unused — reserved for future penalty scoring
    peak_expand_radius: int = 18         # unused — reserved for future expansion logic

    # ── Page detection ───────────────────────────────────────────────────
    page_detect_max_dim: int = 900
    min_page_area_ratio: float = 0.07
    max_page_area_ratio: float = 0.80
    page_aspect_range: Tuple[float, float] = (0.55, 0.85)
    page_confidence_threshold: float = 0.30

    # ── Clustering ───────────────────────────────────────────────────────
    cluster_similarity_threshold: float = 0.70
    top_k_frames_per_cluster: int = 3
    fallback_candidate_limit: int = 24
    fallback_min_separation: int = 6

    # ── Output geometry ──────────────────────────────────────────────────
    output_width: int = 1240
    output_height: int = 1754
    max_deskew_angle: float = 10.0

    # ── Enhancement ──────────────────────────────────────────────────────
    shadow_norm_kernel: int = 81
    enhance_method: str = "unsharp"      # "unsharp" | "clahe" | "none"
    unsharp_sigma: float = 1.0
    unsharp_strength: float = 0.5
    clahe_clip_limit: float = 1.6
    clahe_tile_size: int = 8
    thresh_block_size: int = 31          # must be odd; larger handles wider lighting variation
    thresh_c: int = 10                   # smaller keeps more ink

    # ── Extra fields referenced by backend.py ────────────────────────────
    deblur_method: str = "wiener"        # reserved — not yet applied
    pdf_dpi: int = 150                   # controls JPEG compression quality in PDF


# ─── Geometry helpers ─────────────────────────────────────────────────────────

def _order_points(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype=np.float32)
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


def _four_point_transform(image: np.ndarray, pts: np.ndarray) -> np.ndarray:
    rect = _order_points(pts)
    tl, tr, br, bl = rect
    maxW = max(int(np.linalg.norm(br - bl)), int(np.linalg.norm(tr - tl)))
    maxH = max(int(np.linalg.norm(tr - br)), int(np.linalg.norm(tl - bl)))
    dst  = np.array([[0, 0], [maxW - 1, 0], [maxW - 1, maxH - 1], [0, maxH - 1]],
                    dtype=np.float32)
    M = cv2.getPerspectiveTransform(rect, dst)
    return cv2.warpPerspective(image, M, (maxW, maxH))


def _resize_to_height(image: np.ndarray, height: int) -> np.ndarray:
    ratio = height / image.shape[0]
    return cv2.resize(image, (int(image.shape[1] * ratio), height),
                      interpolation=cv2.INTER_AREA)


# ─── DocScanner ───────────────────────────────────────────────────────────────

class _DocScanner:
    def __init__(self, min_area_ratio: float = 0.07, max_angle_range: float = 40.0):
        self.min_area_ratio = min_area_ratio
        self.max_angle_range = max_angle_range

    def _filter_corners(self, corners: list, min_dist: float = 20.0) -> list:
        filtered: list = []
        for c in corners:
            if all(dist.euclidean(r, c) >= min_dist for r in filtered):
                filtered.append(c)
        return filtered

    def _angle_between(self, u: np.ndarray, v: np.ndarray) -> float:
        cos = np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9)
        return np.degrees(math.acos(np.clip(cos, -1.0, 1.0)))

    def _get_angle(self, p1, p2, p3) -> float:
        a = np.radians(np.array(p1))
        b = np.radians(np.array(p2))
        c = np.radians(np.array(p3))
        return self._angle_between(a - b, c - b)

    def _angle_range(self, quad: np.ndarray) -> float:
        tl, tr, br, bl = quad
        return float(np.ptp([
            self._get_angle(tl[0], tr[0], br[0]),
            self._get_angle(bl[0], tl[0], tr[0]),
            self._get_angle(tr[0], br[0], bl[0]),
            self._get_angle(br[0], bl[0], tl[0]),
        ]))

    def _is_valid(self, cnt: np.ndarray, w: int, h: int) -> bool:
        return (
            len(cnt) == 4
            and cv2.contourArea(cnt) > w * h * self.min_area_ratio
            and self._angle_range(cnt) < self.max_angle_range
        )

    def _lsd_corners(self, edged: np.ndarray) -> list:
        try:
            from pylsd.lsd import lsd
            lines = lsd(edged)
        except Exception:
            return []
        if lines is None or len(lines) == 0:
            return []
        lines = lines.squeeze().astype(np.int32).tolist()
        if isinstance(lines[0], int):
            lines = [lines]
        h_canvas = np.zeros(edged.shape, dtype=np.uint8)
        v_canvas = np.zeros(edged.shape, dtype=np.uint8)
        corners: list = []
        for line in lines:
            x1, y1, x2, y2 = line[:4]
            if abs(x2 - x1) > abs(y2 - y1):
                (x1, y1), (x2, y2) = sorted(((x1, y1), (x2, y2)), key=lambda p: p[0])
                cv2.line(h_canvas, (max(x1 - 5, 0), y1),
                         (min(x2 + 5, edged.shape[1] - 1), y2), 255, 2)
            else:
                (x1, y1), (x2, y2) = sorted(((x1, y1), (x2, y2)), key=lambda p: p[1])
                cv2.line(v_canvas, (x1, max(y1 - 5, 0)),
                         (x2, min(y2 + 5, edged.shape[0] - 1)), 255, 2)

        def _canvas_to_pts(canvas):
            cnts, _ = cv2.findContours(canvas, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            cnts = sorted(cnts, key=lambda c: cv2.arcLength(c, True), reverse=True)[:2]
            out  = np.zeros(canvas.shape, dtype=np.uint8)
            pts  = []
            for c in cnts:
                c  = c.reshape(c.shape[0], c.shape[2])
                xs, ys = c[:, 0], c[:, 1]
                xmn, xmx = xs.min() + 2, xs.max() - 2
                ly1 = int(np.average(c[xs == xmn][:, 1])) if (xs == xmn).any() else ys.min()
                ly2 = int(np.average(c[xs == xmx][:, 1])) if (xs == xmx).any() else ys.max()
                cv2.line(out, (xmn, ly1), (xmx, ly2), 1, 1)
                pts.extend([(xmn, ly1), (xmx, ly2)])
            return out, pts

        hc, hpts = _canvas_to_pts(h_canvas)
        vc, vpts = _canvas_to_pts(v_canvas)
        corners += hpts + vpts
        ys, xs   = np.where(hc + vc == 2)
        corners += list(zip(xs.tolist(), ys.tolist()))
        return self._filter_corners(corners)

    def get_contour(self, rescaled: np.ndarray) -> np.ndarray:
        MORPH, CANNY = 9, 84
        h, w, _ = rescaled.shape
        gray    = cv2.GaussianBlur(cv2.cvtColor(rescaled, cv2.COLOR_BGR2GRAY), (7, 7), 0)
        kernel  = cv2.getStructuringElement(cv2.MORPH_RECT, (MORPH, MORPH))
        dilated = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel)
        edged   = cv2.Canny(dilated, 0, CANNY)

        approx_contours = []

        corners = self._lsd_corners(edged)
        if len(corners) >= 4:
            quads = []
            for quad in itertools.combinations(corners, 4):
                pts32 = np.array([[p] for p in _order_points(np.array(quad))], dtype="int32")
                quads.append(pts32)
            quads = sorted(quads, key=cv2.contourArea, reverse=True)[:5]
            quads = sorted(quads, key=self._angle_range)
            if quads and self._is_valid(quads[0], w, h):
                approx_contours.append(quads[0])

        cnts, _ = cv2.findContours(edged.copy(), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:5]:
            approx = cv2.approxPolyDP(c, 80, True)
            if self._is_valid(approx, w, h):
                approx_contours.append(approx)
                break

        if not approx_contours:
            screen = np.array([[[w, 0]], [[w, h]], [[0, h]], [[0, 0]]])
        else:
            screen = max(approx_contours, key=cv2.contourArea)
        return screen.reshape(4, 2)


# ─── Scoring helpers ──────────────────────────────────────────────────────────

def _compute_sharpness(gray: np.ndarray) -> float:
    return float(1.0 - np.exp(-cv2.Laplacian(gray, cv2.CV_64F).var() / 300.0))


def _compute_feature_stability(
    gray: np.ndarray, orb: cv2.ORB
) -> Tuple[float, int, Optional[np.ndarray]]:
    kps, descs = orb.detectAndCompute(gray, None)
    n_kp = len(kps)
    if n_kp == 0:
        return 0.0, 0, None
    density    = 1.0 - np.exp(-n_kp / 300.0)
    pts        = np.array([k.pt for k in kps])
    h, w       = gray.shape
    uniformity = min(1.0, pts[:, 0].std() / (w + 1e-6) + pts[:, 1].std() / (h + 1e-6))
    return float(0.6 * density + 0.4 * uniformity), n_kp, descs


def _compute_motion_consistency(
    prev: Optional[np.ndarray], curr: np.ndarray, max_motion: float, thumb_w: int = 320
) -> float:
    if prev is None:
        return 1.0
    scale = thumb_w / curr.shape[1]
    p     = cv2.resize(prev, None, fx=scale, fy=scale)
    c     = cv2.resize(curr, None, fx=scale, fy=scale)
    flow  = cv2.calcOpticalFlowFarneback(p, c, None, 0.5, 3, 15, 3, 5, 1.2, 0)
    mag   = np.sqrt(flow[..., 0] ** 2 + flow[..., 1] ** 2).mean()
    return float(max(0.0, 1.0 - mag / max_motion))


def _compute_homography_quality(
    descs_curr, descs_ref, kps_curr, kps_ref, bf: cv2.BFMatcher
) -> float:
    if descs_curr is None or descs_ref is None:
        return 0.0
    if len(descs_curr) < 4 or len(descs_ref) < 4:
        return 0.0
    matches = bf.knnMatch(descs_curr, descs_ref, k=2)
    good    = [m for m, n in matches if m.distance < 0.75 * n.distance]
    if len(good) < 4:
        return 0.0
    src = np.float32([kps_curr[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst = np.float32([kps_ref[m.trainIdx].pt  for m in good]).reshape(-1, 1, 2)
    _, mask = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
    return 0.0 if mask is None else float(mask.ravel().sum() / len(good))


# ─── Enhancement ──────────────────────────────────────────────────────────────

def _enhance(gray: np.ndarray, cfg: PipelineConfig) -> np.ndarray:
    k    = cfg.shadow_norm_kernel | 1
    bg   = cv2.GaussianBlur(gray, (k, k), 0)
    norm = cv2.divide(gray, bg, scale=255)

    if cfg.enhance_method == "clahe":
        clahe    = cv2.createCLAHE(
            clipLimit=cfg.clahe_clip_limit,
            tileGridSize=(cfg.clahe_tile_size, cfg.clahe_tile_size),
        )
        enhanced = clahe.apply(norm)
    elif cfg.enhance_method == "none":
        enhanced = norm
    else:  # unsharp
        blr      = cv2.GaussianBlur(norm, (0, 0), cfg.unsharp_sigma)
        enhanced = cv2.addWeighted(
            norm, 1.0 + cfg.unsharp_strength, blr, -cfg.unsharp_strength, 0
        )

    thresh = cv2.adaptiveThreshold(
        enhanced, 255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY,
        cfg.thresh_block_size, cfg.thresh_c,
    )
    return thresh


# ─── Perceptual hash dedup ────────────────────────────────────────────────────

def _phash(gray: np.ndarray, size: int = 16) -> np.ndarray:
    small = cv2.resize(gray, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32)
    return (small > small.mean()).ravel()


def _cluster_pages(
    pages: List[np.ndarray],
    confidences: List[float],
    threshold: float,
    top_k: int,
) -> List[np.ndarray]:
    hashes   = [_phash(p) for p in pages]
    clusters: List[List[int]] = []
    for i in range(len(pages)):
        placed = False
        for cluster in clusters:
            sim = 1.0 - np.sum(hashes[i] != hashes[cluster[0]]) / len(hashes[i])
            if sim >= threshold:
                cluster.append(i)
                placed = True
                break
        if not placed:
            clusters.append([i])
    result: List[np.ndarray] = []
    for cluster in clusters:
        for idx in sorted(cluster, key=lambda x: confidences[x], reverse=True)[:top_k]:
            result.append(pages[idx])
    return result


# ─── PDF assembly ─────────────────────────────────────────────────────────────

def _build_pdf(
    pages: List[np.ndarray],
    output_path: str,
    tmp_dir: Path,
    dpi: int = 150,
    page_size: Tuple[float, float] = A4,
) -> None:
    pw, ph = page_size
    c = rl_canvas.Canvas(output_path, pagesize=page_size)
    quality = max(30, min(95, int(dpi / 3)))   # rough JPEG quality mapping
    for i, page_img in enumerate(pages):
        pil_img  = Image.fromarray(page_img)
        tmp_path = str(tmp_dir / f"_tmp_{i:04d}.jpg")
        pil_img.save(tmp_path, "JPEG", quality=quality)
        img_w, img_h = pil_img.size
        scale  = min(pw / img_w, ph / img_h)
        draw_w, draw_h = img_w * scale, img_h * scale
        c.drawImage(tmp_path, (pw - draw_w) / 2, (ph - draw_h) / 2,
                    width=draw_w, height=draw_h)
        c.showPage()
        Path(tmp_path).unlink(missing_ok=True)
    c.save()


# ─── Main entry point ─────────────────────────────────────────────────────────

def run_pipeline(
    cfg: PipelineConfig,
    on_progress: Callable[[PipelineProgress], None],
) -> PipelineResult:
    """
    Blocking function. Runs the full pipeline and calls on_progress
    after each major stage. Raises on unrecoverable errors.
    """

    def _progress(pct: int, step: str, stats: Optional[Dict] = None) -> None:
        on_progress(PipelineProgress(
            status="running",
            progress=pct,
            current_step=step,
            stats=stats,
        ))

    # ── 0. Prepare output dirs ────────────────────────────────────────────
    root = Path(cfg.output_dir)
    dirs = {}
    for name in ["frames", "warped", "final_pages", "debug"]:
        d = root / name
        d.mkdir(parents=True, exist_ok=True)
        dirs[name] = d

    _progress(2, "Extracting frames")

    # ── 1. Extract frames ─────────────────────────────────────────────────
    if not os.path.isfile(cfg.video_path):
        raise FileNotFoundError(f"Video not found: {cfg.video_path}")

    cap = cv2.VideoCapture(cfg.video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {cfg.video_path}")

    native_fps   = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    interval     = max(1, int(round(native_fps / cfg.extraction_fps)))

    raw_frames:   List[np.ndarray] = []
    frame_ids:    List[int]        = []
    frame_idx = 0

    while True:
        ok, frame = cap.read()
        if not ok or len(raw_frames) >= cfg.max_frames:
            break
        if frame_idx % interval == 0:
            raw_frames.append(frame)
            frame_ids.append(frame_idx)
        frame_idx += 1
        if frame_idx % max(1, total_frames // 20) == 0:
            pct = int(2 + 18 * frame_idx / max(total_frames, 1))
            _progress(pct, "Extracting frames")

    cap.release()

    if not raw_frames:
        raise RuntimeError("No frames could be extracted from the video.")

    _progress(20, f"Scoring {len(raw_frames)} frames")

    # ── 2. Score frames ───────────────────────────────────────────────────
    orb = cv2.ORB_create(nfeatures=800)
    bf  = cv2.BFMatcher(cv2.NORM_HAMMING)

    grays     = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in raw_frames]
    orb_cache = [orb.detectAndCompute(g, None) for g in grays]

    records:   List[Dict] = []
    prev_gray: Optional[np.ndarray] = None
    hop = 3

    for i in range(len(raw_frames)):
        gray       = grays[i]
        kps_i, descs_i = orb_cache[i]
        s_sharp         = _compute_sharpness(gray)
        s_feat, n_kp, _ = _compute_feature_stability(gray, orb)
        s_motion        = _compute_motion_consistency(prev_gray, gray, cfg.max_motion_magnitude)
        ref_idx         = i + hop if (i + hop) < len(raw_frames) else max(0, i - hop)
        kps_ref, descs_ref = orb_cache[ref_idx]
        s_homo          = _compute_homography_quality(descs_i, descs_ref, kps_i, kps_ref, bf)
        composite = (
            cfg.weight_sharpness          * s_sharp
            + cfg.weight_feature_stability  * s_feat
            + cfg.weight_motion_consistency * s_motion
            + cfg.weight_homography_quality * s_homo
        )
        records.append({
            "idx": i, "sharpness": round(s_sharp, 4),
            "feature_stability": round(s_feat, 4),
            "motion_consistency": round(s_motion, 4),
            "homography_quality": round(s_homo, 4),
            "composite_score": round(composite, 4),
            "n_keypoints": n_kp,
        })
        prev_gray = gray

    df_scores = pd.DataFrame(records)
    df_scores.to_csv(str(root / "quality_report.csv"), index=False)

    _progress(40, "Selecting best frames")

    # ── 3. Adaptive peak selection ────────────────────────────────────────
    scores   = df_scores["composite_score"].values
    smoothed = gaussian_filter1d(scores.astype(np.float64), sigma=cfg.adaptive_smooth_sigma)

    peak_indices, _ = find_peaks(smoothed, distance=cfg.adaptive_min_peak_distance)
    if len(peak_indices) == 0:
        peak_indices = np.array([int(np.argmax(smoothed))], dtype=int)

    floor_score = np.percentile(scores, cfg.adaptive_floor_quantile * 100)
    above_floor = [i for i in peak_indices if scores[i] >= floor_score]
    if len(above_floor) == 0:
        above_floor = [
            i for i in peak_indices
            if scores[i] >= np.median(scores[peak_indices])
        ]

    accepted_frames  = [raw_frames[i] for i in above_floor]

    if not accepted_frames:
        raise RuntimeError("No frames passed the quality filter. "
                           "Try lowering adaptive_floor_quantile or min_sharpness_score.")

    _progress(55, f"Warping {len(accepted_frames)} pages")

    # ── 4. Warp + enhance ─────────────────────────────────────────────────
    scanner      = _DocScanner(min_area_ratio=cfg.min_page_area_ratio)
    warped_pages: List[np.ndarray] = []
    confidences:  List[float]      = []

    for i, frame in enumerate(accepted_frames):
        try:
            ratio      = frame.shape[0] / 500
            small      = _resize_to_height(frame, 500)
            screen_cnt = scanner.get_contour(small)
            h, w, _    = small.shape
            cnt_area   = cv2.contourArea(
                np.array([[p] for p in screen_cnt], dtype="int32")
            )
            confidence = cnt_area / (h * w)
            warped     = _four_point_transform(frame, screen_cnt * ratio)
            gray       = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
            page       = _enhance(gray, cfg)
            page       = cv2.resize(
                page, (cfg.output_width, cfg.output_height),
                interpolation=cv2.INTER_LANCZOS4,
            )
            warped_pages.append(page)
            confidences.append(confidence)

            if cfg.save_intermediate:
                cv2.imwrite(str(dirs["warped"] / f"page_{i:04d}.png"), page)

        except Exception:
            # Skip frames that fail warp — don't abort the whole job
            traceback.print_exc()

        pct = int(55 + 20 * (i + 1) / len(accepted_frames))
        _progress(pct, f"Warping page {i + 1}/{len(accepted_frames)}")

    if not warped_pages:
        raise RuntimeError("All frames failed perspective warp. Check video content.")

    _progress(76, "Removing duplicate pages")

    # ── 5. Deduplicate ────────────────────────────────────────────────────
    final_pages = _cluster_pages(
        warped_pages,
        confidences,
        threshold=cfg.cluster_similarity_threshold,
        top_k=cfg.top_k_frames_per_cluster,
    )

    for idx, page in enumerate(final_pages):
        cv2.imwrite(str(dirs["final_pages"] / f"final_{idx:04d}.png"), page)

    _progress(85, f"Building PDF ({len(final_pages)} pages)")

    # ── 6. Build PDF ──────────────────────────────────────────────────────
    pdf_path = str(root / cfg.pdf_filename)
    _build_pdf(final_pages, pdf_path, dirs["final_pages"], dpi=cfg.pdf_dpi)

    # ── 7. Assemble stats ─────────────────────────────────────────────────
    stats = {
        "frames_extracted":    len(raw_frames),
        "frames_selected":     len(accepted_frames),
        "pages_warped":        len(warped_pages),
        "pages_in_pdf":        len(final_pages),
        "mean_confidence":     round(float(np.mean(confidences)), 3),
        "min_confidence":      round(float(np.min(confidences)),  3),
        "mean_composite_score": round(float(np.mean(scores)), 3),
        "pdf_size_kb":         round(Path(pdf_path).stat().st_size / 1024, 1),
    }

    _progress(100, "Complete", stats)

    return PipelineResult(pdf_path=pdf_path, stats=stats)