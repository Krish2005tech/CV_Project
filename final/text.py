import json
from pathlib import Path

# ====== CHANGE THIS PATH IF NEEDED ======
p = Path(r"d:\College\Semester  (6)\cv\project\final\video_to_pdf_pipeline.ipynb")

# ====== LOAD NOTEBOOK ======
nb = json.loads(p.read_text(encoding="utf-8"))

# ====== CLEAN EXPLANATIONS ======
expl = {
1:["Installs required Python packages for the pipeline (currently commented out)."],

2:["Imports all libraries used throughout the notebook and prints key version checks."],

3:["Defines pipeline configuration values and prepares/cleans output directories.",
   "Composite frame score: $S = w_s s + w_f f + w_m m + w_h h$."],

4:["Extracts frames from video at a sampling interval and visualizes sample frames.",
   "Effective FPS: $\\mathrm{fps}_{eff}=\\frac{\\mathrm{fps}_{native}}{\\mathrm{interval}}$."],

5:["Computes per-frame quality metrics (sharpness, feature stability, motion consistency, homography quality) and a weighted composite score.",
   "$\\text{sharp}=1-e^{-\\mathrm{Var}(\\nabla^2 I)/300}$, $\\text{motion}=\\max(0,1-\\bar{\\|flow\\|}/M)$, $S=w_s s+w_f f+w_m m+w_h h$."],

6:["Plots score trends and keypoint counts to inspect frame quality distributions."],

7:["Applies Gaussian smoothing and peak detection to select high-quality candidate frames.",
   "$\\tilde{s}=G_\\sigma * s$ and local maxima selection."],

8:["Defines geometric helper functions for point ordering, perspective transform, and resizing.",
   "$\\mathbf{x}' \\sim H\\mathbf{x}$."],

9:["Defines the DocScanner class to detect valid page quadrilaterals via edges, lines, and contour constraints."],

10:["Loads one accepted frame for debugging and displays metadata."],

11:["Rescales the test frame and converts it to grayscale.",
    "$r=\\frac{H_{orig}}{H_{rescaled}}$."],

12:["Applies Gaussian blur to suppress noise.",
    "$I_b = G_\\sigma * I$."],

13:["Performs morphological closing to bridge edge gaps.",
    "$I_{close}=(I\\oplus K)\\ominus K$."],

14:["Runs Canny edge detection and evaluates edge density."],

15:["Detects the page contour and overlays quadrilateral corners.",
    "$c=\\frac{A_{quad}}{WH}$."],

16:["Applies perspective warp using detected corner mapping.",
    "$\\mathbf{x}' \\sim H\\mathbf{x}$."],

17:["Normalizes illumination using blurred background division.",
    "$I_n = 255\\cdot \\frac{I}{B}$."],

18:["Applies unsharp masking for detail enhancement.",
    "$I_s=(1+\\alpha)I-\\alpha(G_\\sigma*I)$."],

19:["Applies adaptive thresholding with local window.",
    "$T(x,y)=\\mu_G(x,y)-C$."],

20:["Compares original, warped, and processed outputs."],

21:["Processes all accepted frames: contour detection, warp, enhancement, resizing.",
    "$c=\\frac{A_{quad}}{WH}$."],

22:["Clusters near-duplicate pages using perceptual hash similarity.",
    "$sim=1-\\frac{d_H(h_i,h_j)}{|h|}$."],

23:["Builds final PDF with aspect ratio preserving scaling.",
    "$s=\\min(\\frac{W_p}{W_i},\\frac{H_p}{H_i})$."],

24:["Exports quality metrics and summary statistics.",
    "$\\bar{c}=\\frac{1}{N}\\sum_{i=1}^{N} c_i$."]
}

# ====== PROCESS NOTEBOOK ======
new_cells = []
code_idx = 0

for cell in nb.get("cells", []):
    if cell.get("cell_type") == "code":
        code_idx += 1

        md_cell = {
            "cell_type": "markdown",
            "metadata": {"language": "markdown"},
            "source": expl.get(
                code_idx,
                ["Pipeline step description."]
            )
        }

        new_cells.append(md_cell)

    new_cells.append(cell)

nb["cells"] = new_cells

# ====== SAVE UPDATED NOTEBOOK ======
p.write_text(json.dumps(nb, indent=4, ensure_ascii=False), encoding="utf-8")

print(f"✅ Done! Inserted {code_idx} markdown explainer cells.")