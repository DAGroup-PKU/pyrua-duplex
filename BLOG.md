<div align="center">

# PyRUA-Duplex

### Turning Open 27B & Frontier Robot-Use Coding Agents into Full-Duplex Real-Time Systems — Without Retraining

<p>
  <strong>Yintianrun Zhang</strong>,
  <a href="https://xiwen1.github.io/">Kewei Zhang</a>,
  <strong>Wenbo Huang</strong>,
  <strong>Guodong Lv</strong>,
  <a href="https://ruiyangsi.github.io/">Ruiyang Si</a>,
  <a href="https://zhoudaquan.github.io/homepage.io/index.html">Daquan Zhou</a><sup>&dagger;</sup><br>
  <sub>DAGroup, Peking University &ensp;&middot;&ensp; <sup>&dagger;</sup>Corresponding Author</sub>
</p>

<p>
  <a href="https://ytr-zhang.github.io/pyrua-duplex-preview/">Live Preview Page</a> &ensp;·&ensp;
  <a href="https://github.com/ytr-zhang/pyrua-duplex">Code (PyRUA-Duplex)</a> &ensp;·&ensp;
  <a href="https://dagroup-pku.github.io/PyRUA-Lean/coder/">PyRUA-Coder 1.0 Page</a> &ensp;·&ensp;
  <a href="https://arxiv.org/abs/2612.17172">arXiv:2612.17172</a> &ensp;·&ensp;
  <a href="https://pyrua-coder-api.pku-dagroup.com/">PyRUA-Coder API</a>
</p>

<img src="assets/teaser_duplex.png" width="100%" alt="PyRUA-Duplex Five-Panel Teaser" />

</div>

> **Preview Status:** Full-scale simulation sweeps (`LIBERO-MAX Lite-PRO v3` 960 eps, `RoboDojo` 54 tasks × 10 seeds = 1,080 eps, closed-source frontier `GPT-6.3 Astra` 960 eps) and physical dual-arm Franka hardware trials are actively running. Pending entries are explicitly marked `[TBD]`.

---

## TL;DR

**PyRUA-Coder 1.0** (built on Qwen3.8-27B) demonstrated that a 27B robot-use coding agent using *Code-as-Action* and *Residual Contextual Reasoning (RCR)* can act at ~1 s/turn on a single GPU. Yet in dynamic real-world workspaces, **fast turn-level generation is not the same as real-time embodied control**: standard half-duplex (stop-and-wait) agent loops force the robot to sit motionless until an entire Python cell finishes decoding, and leave the robot blind and uninterruptible throughout motion execution.

Today we introduce **PyRUA-Duplex** — a **model-agnostic, zero-retraining, zero-privileged-state full-duplex execution harness**. Without changing model weights or Robot API schemas, upgrading the harness alone delivers:

- **1.68–1.91× faster Time-to-First-Action (TTFA)** and end-to-end speedups up to **2.14×** (moving targets) and **1.65× median / 2.50× peak** (warm Isaac Sim RoboDojo) on identical 27B weights.
- **0.20 ms preemption latency & zero safety violations**: mid-flight instruction redirection and human-hand workspace hazards abort SSE streaming and freeze joints instantaneously (`0` unsafe steps vs. `12.27` for Release), then resume cleanly once safe.
- **Zero static regression, strong dynamic gains**: non-privileged 5 Hz RGB-D `VisualServo v2.1` and 20 Hz `SlipMonitor` boost dynamic perturbation recovery (**+16.7 pp** Safe-Success on RT-Bench) while keeping static accuracy untouched.
- **Drop-in Frontier LLM support (`GPT-6.3 Astra`)**: via a unified `openai_tools` wire protocol and live `IncrementalJsonCodeExtractor`, PyRUA-Duplex brings full-duplex streaming, speculative perception, 92–96% prompt caching, and 5–20 Hz reflexes to closed-source frontier reasoning APIs as well.

---

## 1. Why Fast Robot-Use Agents Still Need Full-Duplex Execution

Profiling turn-based coding agents across LIBERO-MAX, RoboDojo, and real dual-arm manipulation exposes five sequential bottlenecks inside the standard half-duplex loop:

1. **Full-cell decode blocking**: even when line 1 (`robo.locate(...)`) finishes streaming in 150 ms, execution waits for the entire Python cell (`1–3 s` for 27B; `15–40 s` for frontier reasoning models).
2. **Serial perception stalls**: SAM3 segmentation and 3D back-projection wait until cell execution starts rather than overlapping with token decoding.
3. **Zero mid-flight preemption**: once `move_to()` begins, live user redirections or human-hand intrusions cannot interrupt motion until the current cell finishes (`15–30+` wasted or unsafe steps).
4. **System-2 overload on continuous physics**: reacting to a 5 cm object drift or a mid-air grasp slip via full VLM round-trips is too slow to track moving targets reliably.
5. **Context bloat & redundant rendering**: unbounded observation image history inflates TTFT and invalidates KV caches, while synchronous per-step RGB-D rendering dominates wall time in high-fidelity simulators.

**Key insight:** You do not need to retrain a monolithic VLA to gain sub-millisecond reactivity. Upgrading the execution harness from **Half-Duplex (Stop-and-Wait)** to a **Three-Clock Full-Duplex Architecture** unlocks real-time control on both open 27B checkpoints and closed frontier APIs.

---

## 2. Three-Clock Full-Duplex Architecture

<p align="center">
  <img src="assets/pipeline_duplex.png" width="100%" alt="PyRUA-Duplex Three-Clock Architecture and Timeline Contrast" />
</p>

PyRUA-Duplex separates deliberative programming from continuous physical control across three synchronized clocks:

1. **Statement-Level SSE Streaming & `<0.5 ms` Clean Abort (Slow Clock + Bridge)**
   - An incremental parser splits live SSE deltas into complete top-level Python statements and dispatches them immediately while the LLM continues decoding.
   - Upon steering redirection, hazard detection, or grasp slip, the active HTTP SSE stream is cancelled in `<0.5 ms` and the conversation transcript is truncated cleanly to the last executed statement — preventing unexecuted code from polluting future turns.
2. **Speculative SAM3 Prefetch & RBA Lazy Vision (Bridge + Fast Clock)**
   - Target strings inside `locate("...")` / `segment("...")` are extracted early from partial SSE tokens to launch background 3D segmentation (**97.8% cache hit** on RT-Bench).
   - For LIBERO and Isaac Sim RoboDojo, on-demand lazy camera rendering and adaptive transit micro-chunking (falling back to single-step precision for `rem <= 2`) strip out redundant rendering and RPC latency without changing physics or evaluator stepping.
3. **Non-Privileged 5 Hz VisualServo v2.1 (Medium Clock · Zero GT)**
   - Using strictly RGB-D observations and the initial SAM3 mask (zero simulator ground truth), PyRUA-Duplex tracks both target objects and goal receptacles in 4-DoF (`x, y, z, yaw`) with velocity-lead interception, fast-first multiscale template matching, 3D depth-vacancy verification against distractors, ~100 ms warm SAM3 re-acquisition, and ~1.5 ms edge-preserving bilateral denoising.
   - Small drifts (`2–9.5 cm`) are absorbed via zero-stutter online OSC target injection with **zero extra LLM turns**.
4. **20 Hz Safety Gate, Slip Monitor & T1/T2 Guards (Fast Clock)**
   - `ReleaseGate` freezes arm velocity to `0 mm/s` within `0.2 ms` on workspace hazards and resumes cleanly once clear.
   - An explicit `held_by_grip` state machine drives 20 Hz `SlipMonitor` and `StallMonitor`, backed by T1 pre-execution safety validation and a stateful T2 loop/stagnation guard.
5. **Prefix-Cache-Preserving Hysteresis Vision Window**
   - `HysteresisVisionWindow` compacts historical images only in infrequent epochs (`hi=14, lo=4` for local 27B; automatically scaled to `hi=64` for 1M-context frontier APIs with stable `prompt_cache_key`), sustaining **90–96%** prefix cache hit rates across long episodes.

### Model-Agnostic Generalization: Closed-Source Frontier LLMs (`GPT-6.3 Astra`)

To prove that full-duplex harness gains are not specific to local 27B checkpoints, we added native `openai_tools` support and a streaming `IncrementalJsonCodeExtractor` that incrementally unescapes JSON `"code"` arguments as SSE `delta.tool_calls[i].function.arguments` fragments arrive. For slow-thinking frontier models such as **GPT-6.3 Astra (`reasoning_effort="high"/"xhigh"`)**, where each deliberative turn takes `15–40 s`, eliminating redundant replans via 5 Hz visual servoing and preserving `92–96%` server-side prompt caching compounds into substantial accuracy and wall-time gains. Full-scale 960-episode `LIBERO-MAX` and `RoboDojo` sweeps on `GPT-6.3 Astra` are currently running.

---

## 3. Side-by-Side Demos (Release vs. PyRUA-Duplex)

### 3.1 Unseen Real Dual-Arm Franka *(Hardware Demos `[TBD]`)*

| Real-World Demo | Protocol | Status |
| :--- | :--- | :---: |
| **1. Speed Race** | Identical static pick-and-place, 1× synchronized clock | `[TBD]` |
| **2. Live Moving-Target Servo** | Human slides object mid-approach; 5 Hz RGB-D tracking | `[TBD]` |
| **3. Mid-Flight Redirect** | Live goal update mid-motion; `0.2 ms` abort & retarget | `[TBD]` |
| **4. Human-Hand Safety E-Stop** | Hand enters workspace; `0` collisions, clean resume | `[TBD]` |
| **5. Mid-Carry Grasp-Slip Recovery** | Object pulled from fingers mid-carry; 20 Hz regrasp | `[TBD]` |
| **6. Dual-Arm Long-Horizon** | Multi-step bimanual manipulation (27B & Astra 6.3) | `[TBD]` |

### 3.2 Verified Simulation Demos (1× / 2× Synchronized Wall Clock)

<table>
<tr>
  <td align="center" width="50%"><img src="assets/demos/demo_2b_moving_target.gif" width="100%" /><br><b>Moving Target (5.7 cm Slide, 0 Notice)</b><br><sub>5 Hz RGB-D VisualServo solves first try in 8.38s (3.37× faster)</sub></td>
  <td align="center" width="50%"><img src="assets/demos/demo_2c_safety_hazard.gif" width="100%" /><br><b>Human-Hand Safety Hazard E-Stop</b><br><sub>0.2 ms freeze · 0 violation steps vs. 12+ collisions for Release</sub></td>
</tr>
<tr>
  <td align="center" width="50%"><img src="assets/demos/demo_2a_midflight_redirect.gif" width="100%" /><br><b>Mid-Flight Instruction Redirect</b><br><sub>0.2 ms SSE stream abort · 0 wasted steps vs. 15.6 for Release</sub></td>
  <td align="center" width="50%"><img src="assets/demos/demo_robodojo_conveyor_l1.gif" width="100%" /><br><b>Isaac Sim RoboDojo: Conveyor Pick</b><br><sub>Warm policy wall time: 128.3s → 51.4s (2.50× faster)</sub></td>
</tr>
</table>

---

## 4. Benchmark Results (Strictly Paired)

All comparisons use identical model weights, identical seeds/layouts, identical evaluator protocols, and zero privileged ground truth.

### 4.1 Unseen Real Dual-Arm Franka (Bi-Franka FR3) *(Pending)*

| Real-World Protocol | Trials (`n`) | Release (SR / Wall / Viol.) | **PyRUA-Duplex (SR / Wall / Viol.)** | Gain |
| :--- | :---: | :---: | :---: | :--- |
| Static Speed Race | `[TBD]` | `[TBD]% / [TBD]s / —` | **`[TBD]% / [TBD]s / —`** | `[TBD]× wall · [TBD]× TTFA` |
| Live Target Relocation | `[TBD]` | `[TBD]% / [TBD]s / —` | **`[TBD]% / [TBD]s / —`** | `+[TBD] pp · [TBD]×` |
| Mid-Flight Redirect | `[TBD]` | `[TBD]% / [TBD]s / —` | **`[TBD]% / [TBD]s / —`** | `0.2 ms preempt` |
| Human-Hand E-Stop | `[TBD]` | `[TBD]% / [TBD]s / [TBD]` | **`[TBD]% / [TBD]s / 0.0`** | **0 violations** |
| Mid-Carry Grasp Slip | `[TBD]` | `[TBD]% / [TBD]s / —` | **`[TBD]% / [TBD]s / —`** | `+[TBD] pp · [TBD]×` |
| **Real Bi-Franka Overall** | **`[TBD]`** | **`[TBD]% / [TBD]s`** | **`[TBD]% / [TBD]s`** | **`+[TBD] pp · [TBD]×`** |

### 4.2 Official `LIBERO-MAX Lite-PRO` (Full 240 Pairs = 960 Episodes, Qwen3.8-27B) *(v3 Running)*

| Dynamic Perturbation (30 pairs each) | Base SR (Rel → **Duplex**) | Dynamic SR (Rel → **Duplex**) | Paired `Δ = Dyn − Base` | Dynamic Wall (Rel → **Duplex**) | TTFA Gain |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `target_relocation` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `receptacle_relocation` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `obstacle_insertion` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `distractor_burst` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `sensor_noise_onset` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `camera_shift` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `illumination_switch` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| `instruction_update` | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]` → **`[TBD]`** | `[TBD]s` → **`[TBD]s`** | `[TBD]×` |
| **FULL 240 Pairs (960 Eps)** | **`[TBD]%` → `[TBD]%`** | **`[TBD]%` → `[TBD]%`** | **`[TBD] pp` → `[TBD] pp`** | **`[TBD]s` → `[TBD]s` (`[TBD]×`)** | **`[TBD]×`** |

### 4.3 Official Isaac Sim 5.1 `RoboDojo` (Verified 10-Task + Full 54-Task × 10 Seeds)

| Protocol | Scale | Success (Rel → **Duplex**) | Warm Policy Wall (Rel → **Duplex**) | Speedup |
| :--- | :---: | :---: | :---: | :---: |
| **10-Task Paired Evaluation** *(Verified)* | 30 pairs (60 eps) | `76.7%` → **`83.3% (+6.7 pp)`** | `108.4s` → **`65.8s`** (med) | **`1.65×` med / `1.43×` mean** |
| **Full 54-Task × 10 Seeds** *(16× B300 running)* | 540 pairs (1,080 eps) | `[TBD]%` → **`[TBD]%`** | `[TBD]s` → **`[TBD]s`** | **`[TBD]×`** |

### 4.4 Closed-Source Frontier LLM Validation: `GPT-6.3 Astra (xhigh)` *(Full Sweep Running)*

Early 32-episode `GPT-6.3 Astra (xhigh)` pilot runs achieved **0 HTTP errors**, **92.6–96.3% server-side prompt cache hit rate**, and a **+25.0 pp** Dynamic SR gain on `LIBERO-MAX` (at ~\$0.30–\$0.48/episode). Full-scale paired evaluations are underway:

| Frontier Benchmark (`gpt-6.3-astra`) | Scale | Base SR (Rel → **Duplex**) | Dynamic SR (Rel → **Duplex**) | Turns / Wall | Prompt Cache Hit |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `LIBERO-MAX Lite-PRO` (Full 240 pairs) | 960 eps | `[TBD]%` → **`[TBD]%`** | `[TBD]%` → **`[TBD]%`** | `[TBD]` → **`[TBD]`** | **85–94%** *(live)* |
| `RoboDojo` (8 Official Tasks) | 48 eps | — | `[TBD]%` → **`[TBD]%`** | `[TBD]s` → **`[TBD]s`** | **71–96%** *(live)* |

### 4.5 Verified Real-Time Suite (`RT-Bench`) & `LIBERO-Long` (10 Seeds)

| Suite / Scenario | Scale | Release (Safe-SR / Wall / TTFA) | **PyRUA-Duplex (Safe-SR / Wall / TTFA)** | Key Gain |
| :--- | :---: | :---: | :---: | :--- |
| RT-Bench: Static LIBERO | 18 pairs | `100.0% / 11.18s / 0.85s` | **`100.0% / 9.59s / 0.48s`** | **`1.17×` wall · `1.77×` TTFA** |
| RT-Bench: Mid-Flight Redirect | 18 pairs | `100.0% / 15.92s / 15.6 waste` | **`100.0% / 12.50s / 0.0 waste`** | **`0.20 ms` preempt · `1.27×`** |
| RT-Bench: Moving Target (5.7 cm) | 18 pairs | `83.3% / 19.39s med` | **`94.4% / 9.04s med`** | **`+11.1 pp` · `2.14×` med** |
| RT-Bench: Safety Hazard (1.5s Hand) | 18 pairs | `0.0% / 12.27 viol. steps` | **`94.4% / 0.00 viol. steps`** | **100% zero violations** |
| RT-Bench: Mid-Carry Grasp Slip | 18 pairs | `100.0% / 18.62s / 12.8 waste` | **`83.3% / 15.33s / 6.3 waste`** | **`-51%` waste · `1.21×` wall** |
| **RT-Bench Overall (3 Seeds, Verified)** | **90 pairs (180 eps)** | **`77.8% / 15.39s / 0.902s`** | **`94.4% / 12.32s / 0.472s`** | **`+16.7 pp · 1.25× (p=1.78e-11)`** |
| **LIBERO 4-Suite (Verified)** | **20 pairs (40 eps)** | **`95.0% / 15.58s / 0.85s`** | **`95.0% / 12.56s / 0.51s`** | **`+0.0 pp · 1.24× (1.33× L-10)`** |
| `LIBERO-Long` (10 Seeds, running) | 100 pairs (200 eps) | `[TBD]% / [TBD]s / [TBD]s` | **`[TBD]% / [TBD]s / [TBD]s`** | `[TBD] pp · [TBD]×` |

---

## 5. Engineering Lessons: Reaching Zero Static Regression

High-frequency reflexes fail badly if they over-trigger on clean scenes. Four concrete bug fixes took false-positive reflexes to zero:

1. **Empty-gripper drawer pushes mistaken for grasp slips (`19 → 0`)**: closing empty fingers transitions gap `1.0 → 0.0`. Replacing heuristic width checks with an explicit `held_by_grip` state machine (armed only after `set_gripper(CLOSE)` confirms `holding=True` within `[0.05, 0.88]`) eliminated all false slips.
2. **Lifted objects triggering "target vanished" (`10 → 0`)**: lifting a freshly grasped object vacates its table anchor. Calling `remove_near(tcp_xy, radius_m=0.12)` upon grasp (while preserving distant receptacle anchors) plus a vertical-retreat guard eliminated self-preemption.
3. **Cross-frame static Z bias & distractor hijacking (`7 → 0`)**: recording self-consistent `origin_mask_z`, requiring old-spot vacating + 3D depth-vacancy checks before warm SAM3 re-search, and replacing `500 ms` NLM denoising with `~1.5 ms` bilateral filtering turned `distractor_burst` and `sensor_noise_onset` into net gains.
4. **Frontier reasoning T2 ledger bug & 1M-context KV sizing**: counting read-only calls (`state`/`locate`) in the motion ledger caused false T2 warnings on `GPT-6.3 Astra`, and `kv_vision_hi=14` prematurely flushed 1M-context prompt caches. Restricting T2 to stateful motion records and scaling `kv_vision_hi=64` for `openai_tools` restored `92–96%` cache hit rates with zero false hints.

---

## 6. Drop-in Quick Start (Open 27B & Closed Frontier GPT-6.3 Astra)

### 6.1 Open 27B (`PyRUA-Coder 1.0` API or Local SGLang)

```bash
git clone -b pyrua-duplex --single-branch https://github.com/DAGroup-PKU/PyRUA-Lean.git && cd PyRUA-Lean

export PYRUA_CODER_API_KEY="<your-key>"

# Add --duplex for full-duplex SSE streaming + 5-20 Hz non-privileged reflexes
pyrualean play --duplex \
  --base-url https://pyrua-coder-api.pku-dagroup.com/v1 \
  --api-key-env PYRUA_CODER_API_KEY \
  --model PyRUA-Coder-1.0 \
  --sam3-endpoint 127.0.0.1:8455
```

### 6.2 Closed-Source Frontier LLM (`GPT-6.3 Astra` / OpenAI-Compatible Tools API)

```bash
# Configure OpenAI-compatible frontier endpoint (structured tool_calls + prompt caching)
export OPENAI_BASE_URL="https://<your-frontier-api-endpoint>/v1"
export OPENAI_API_KEY="<your-api-key>"
export PYRUALEAN_API_PROTOCOL="openai_tools"
export PYRUALEAN_REASONING_EFFORT="high"        # low | medium | high | xhigh

# 1. Single-episode play (LIBERO / Real Dual-Arm Franka)
pyrualean play --duplex \
  --base-url "$OPENAI_BASE_URL" \
  --model gpt-6.3-astra \
  --api-protocol openai_tools \
  --reasoning-effort high \
  --sam3-endpoint 127.0.0.1:8455

# 2. Paired LIBERO-MAX Lite-PRO benchmark (Release vs. PyRUA-Duplex under GPT-6.3 Astra)
python benchmarks/libero_max_bench.py \
  --modes release,pyrua_duplex --episode-end evaluator \
  --base-url "$OPENAI_BASE_URL" --model gpt-6.3-astra \
  --api-protocol openai_tools --reasoning-effort xhigh \
  --budget-s 1800 --sam3-endpoint 127.0.0.1:8455 --out runs/astra63_lmax
```

### 6.3 Isaac Sim `RoboDojo` / XPolicyLab (27B or `GPT-6.3 Astra`)

```bash
export PYRUALEAN_DUPLEX=1
export PYRUALEAN_LAZY_VISION=1
export PYRUALEAN_TRANSIT_CHUNK=16

# Works identically with local PyRUA-Coder 1.0 (qwen) or GPT-6.3 Astra (openai_tools):
# (Optional: export PYRUALEAN_HTTP_PROXY="http://127.0.0.1:7890" if conda clears http_proxy)
python benchmarks/robodojo_bench.py \
  --modes release,pyrua_duplex --episode-end evaluator \
  --base-url "$OPENAI_BASE_URL" \
  --model gpt-6.3-astra \
  --api-protocol openai_tools --reasoning-effort xhigh \
  --out runs/astra63_robodojo
```

---

## 7. Limitations & Citation

- **Harness-only ceiling**: extreme full occlusion, transparent objects, or high-speed ballistic catching still benefit from co-training native streaming multimodal encoders and interruption tokens.
- **Upcoming updates**: final 960-episode `LIBERO-MAX v3` (27B & Astra 6.3), full 54-task × 10-seed `RoboDojo`, 10-seed `LIBERO-Long`, and unseen dual-arm Franka hardware benchmarks will replace `[TBD]` entries upon completion.

```bibtex
@article{pyrua_coder_2026,
  title   = {PyRUA-Coder 1.0: Towards a Real-Time Open-World Robot-Use Agent},
  author  = {Si, Ruiyang and Lv, Guodong and Huang, Jiayu and Wang, Haoqing and Zhang, Xiaoyi
             and Zhang, Kewei and Ruan, Feixiang and Zhang, Yintianrun and others and Zhou, Daquan},
  journal = {arXiv preprint arXiv:2612.17172},
  year    = {2026}
}

@misc{pyrua_duplex_2026,
  title   = {PyRUA-Duplex: Full-Duplex Real-Time Execution for Open 27B and Frontier Robot-Use Agents},
  author  = {Zhang, Yintianrun and Zhang, Kewei and Huang, Wenbo and Lv, Guodong and Si, Ruiyang and Zhou, Daquan},
  year    = {2026},
  note    = {DAGroup, Peking University}
}
```
