# PyRUA-Duplex

Real-time voice control for robots in motion

Yintianrun Zhang<sup>&#42;</sup> · [Kewei Zhang](https://xiwen1.github.io/)<sup>&#42;</sup> · Wenbo Huang · Guodong Lv · [Ruiyang Si](https://ruiyangsi.github.io/) · [Ye Huang](https://yeyeah.life/) · [Shukai Gong](https://gongshukai.github.io/)<br>
[Feixiang Ruan](https://vme0522.github.io/) · Jiayu Huang · Hao Chen · Yichen Liu · Yufan Deng · [Daquan Zhou](https://zhoudaquan.github.io/homepage.io/index.html)†

<sup>&#42;</sup> Equal contribution · † Corresponding author

DAGroup, Peking University · December 2026

[Read the article](https://dagroup-pku.github.io/pyrua-duplex/read.html) · [Code on GitHub](https://github.com/DAGroup-PKU/PyRUA-Lean/tree/Duplex) · [Open the editor](https://dagroup-pku.github.io/pyrua-duplex/edit.html)

## Dual-arm Franka robot

[Change the goal · 0:34](assets/redirect-live.mp4)

The speaker redirects the blue pen from its holder to an open palm.

[Move the pen holder · 0:44](assets/bimanual.mp4)

One arm holds the bottle while the other moves the pen holder and picks up the blue pen.

[Adjust the reach · 0:46](assets/refine.mp4)

Six spoken cues guide the white bottle over the blue one, then into the speaker’s hand.

[Release on cue · 0:24](assets/handover.mp4)

The gripper holds the red pen above an open palm until the speaker says to let go.

*“Wait. Put the blue pen in my hand instead.”*

The gripper is already above the pen holder when the speaker changes the destination. The robot keeps its grip, moves to the open palm and releases the pen.

A new instruction can also refine a movement or give the other arm a job. In one trial, the robot keeps a bottle in the air while moving a pen holder across the table.

Each trial runs continuously at its recorded speed, with Mandarin speech and English subtitles.

## How Duplex responds mid-action

A coding agent controls the robot by writing Python. A single cell can locate a bottle, plan a grasp and move the gripper. In a turn-based runtime, execution waits for the whole cell. Once it starts, a new instruction waits for the cell to finish.

**PyRUA-Duplex** starts work as soon as a statement is ready and interrupts it when the goal changes. We keep the 27B [PyRUA-Coder 1.0](https://dagroup-pku.github.io/PyRUA-Lean/coder/) model and robot tools fixed.

![PyRUA-Duplex architecture](assets/architecture_duplex.svg)

[Explore the two feedback paths](https://dagroup-pku.github.io/pyrua-duplex/#architecture)

### Act while thinking

Suppose the model starts writing `robo.locate("wine bottle")`. Once the parser sees the complete `locate` call, SAM3 can start finding the bottle in the current image. When the parser has a complete Python statement, the runtime can execute it while the model writes the next one. If the model takes longer to finish the cell, the robot can spend some of that time moving.

### See while moving

The bottle may shift between the first image and the grasp. Our **non-privileged target tracking** uses RGB-D and SAM3 to estimate where it moved. In LIBERO, the tracker checks every four control steps and adjusts the ongoing reach for small shifts.

**Zero privileged state for target poses.** The policy receives no simulator-provided target position, velocity or displacement vector. See the [observation protocol](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/PYRUA_DUPLEX.md#observations) for the inputs used by the host.

### Know when to stop

When the speaker asks for a handover instead of a drop into the pen holder, the destination changes. Duplex interrupts the current action, cancels outstanding generation and tells the next turn which statements actually ran.

This is *full-duplex execution*. The robot can receive feedback while it acts. A new goal starts a fresh model turn through a streaming API, without retraining the model.

![When the goal changes](assets/pipeline_duplex.svg)

[Replay the interactive diagram](https://dagroup-pku.github.io/pyrua-duplex/#pipeline)

## When does the robot change course?

Both arms start reaching for a wine bottle. At step 10, each receives the same update. *“Actually, put the bowl on the stove.”*

[Watch the paired goal change](assets/redirect.mp4)

Both runs use the same PyRUA-Coder 1.0 weights and tools. Each marker shows the instruction change at simulation step 10.

In this replay, **PyRUA Coder Harness** takes 19 more steps in the old cell. **PyRUA-Duplex+Coder** takes none. Both eventually put the bowl on the stove.

## What if nobody says anything?

In the moving-bowl replay, the bowl slides about 5.7 cm while the gripper approaches. Neither robot gets a message about it. Look at where the fingers close on the first attempt.

[Moving target](assets/moving.mp4) · [Grasp slip](assets/slip.mp4) · [Pause signal](assets/pause.mp4) · [Static scene](assets/static.mp4)

### Sometimes the robot caused the change

One of our first trackers would interrupt a successful grasp. It saw the bowl leave the table and concluded that the target had disappeared. In a sense it was right. The robot had just picked it up.

We now retire the bowl’s tabletop location after a confirmed grasp, while continuing to track the destination. The same distinction matters for a slip. An empty gripper closing to push a drawer can look just like fingers closing around an object that fell out. We check whether the gripper was holding something first.

## Simulation results

RT-Bench · 17.53 to 0 extra steps after a goal change, with 2.42× faster median episodes for moving targets (13/15 vs. 7/15 solved). RoboDojo · 1.46× policy speedup on the ten core tasks.

## How quickly can the robot switch goals?

Across 15 paired redirects, both harnesses solved **15 of 15** tasks. The difference was visible much earlier. After the instruction changed, PyRUA Coder Harness took another 17.53 steps on average in the old cell. PyRUA-Duplex+Coder took **zero**.

When the target moved, PyRUA-Duplex+Coder solved **13 of 15** trials, compared with **7 of 15** for PyRUA Coder Harness. Duplex was faster in all seven pairs where both succeeded. Across all 15 pairs, median episode time fell from 23.53 to **9.71 seconds** (**2.42×**).

How often did the robot finish without closing the gripper a second time? In a [post-hoc analysis](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/PYRUA_DUPLEX.md#rt-bench) of the recorded actions, Duplex solved **11 of 15** trials with one close cycle. The baseline solved **0 of 15** that way.

### RT-Bench · All four intervention scenarios and scoring

[Explore RT-Bench results](https://dagroup-pku.github.io/pyrua-duplex/read.html#reaction)

We count a new close cycle when the gripper switches from open to close. Holding or repeating the close command adds no cycle. This is a retry measure. Contact quality on the first grasp was not scored. [Per-episode measurements](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/benchmarks/rt_bench_3seed_pairs.jsonl)

After a slip, the mean number of extra steps fell from 10.47 to 7.40. Duplex recovered in 12 of 15 trials and the baseline in 14 of 15.

RT-Bench runs in LIBERO across four intervention scenarios (five tasks each, three matching seeds; 60 pairs, 120 episodes total). Across all 60 pairs, Duplex solved 55 of 60 tasks versus 51 of 60 for the baseline (mean episode time 18.84 vs. 25.38 s; median 12.35 vs. 19.97 s). Task success uses the simulator’s final task check. The first five concurrent redirect episodes in both harnesses include cold-start initialization (~80–89 s total, ~15–16 s to first tool call); the remaining ten redirect pairs average 12.92 vs. 19.82 s. We count control calls made during a simulated pause separately.

For a redirect we count completed simulation steps in the original cell after the instruction changes. Reaction time ends at the first measured tool call in a later cell, including perception calls. The mean uses episodes with that timing recorded. The 0.2 ms label in the redirect trace refers to software cancellation. None of these measurements establishes a physical stopping time.

The benchmark injects text updates and pause signals. For a slide or a drop it changes the simulated object without telling the policy. In the 1.5-second pause test, mean action calls during the active signal were 14.60 for PyRUA Coder Harness and 0 for PyRUA-Duplex+Coder. The simulator supplies the signal directly, so this test says nothing about hand detection.

## Faster on all ten core RoboDojo tasks

Take block stacking. Both harnesses succeeded on every layout. Duplex cut mean policy time from 78.7 to 45.8 seconds, saving **33 seconds per trial** with the same model.

[Stack blocks](assets/stack.mp4) · [Conveyor pick](assets/conveyor.mp4) · [Cover blocks](assets/cover.mp4)

Across 100 paired trials on the ten core tasks, mean policy time fell from **121.9 to 83.6 seconds** (**1.46×**), with all ten tasks running faster on average. Duplex solved **81 of 100** tasks within budget (up from 79) and passed **79 of 100** at the finish check (up from 78).

[Compare policy and end-to-end times](https://dagroup-pku.github.io/pyrua-duplex/read.html#transfer)

### RoboDojo · Per-task breakdown across all ten core tasks

All ten core tasks ran faster in policy time (up to **1.76×** on Swap T and **1.72×** on Stack blocks), cutting mean end-to-end time from 160.3 to 118.0 seconds (**1.36×**) while raising both within-budget and finish success.

[Compare all ten RoboDojo core tasks](https://dagroup-pku.github.io/pyrua-duplex/read.html#dojo-chart)

### Earlier three-layout comparison and warm-up protocol

The videos above come from an earlier three-layout evaluation. Its first layout included one-time compilation. Among 14 warm pairs where both runs succeeded, average policy time fell from 89.21 to 62.00 seconds. The table below reports finish counts across all three layouts and mean policy time on the last two.

## What if someone moves the plate?

Once the robot has picked up the bowl, it can keep its grasp and adjust where it lets go. In LIBERO-MAX trials where the destination moved, Duplex succeeded **14 out of 30** times, up from 5. Across all eight types of intervention, it solved **14 more tasks** (**+5.8 pp**) while cutting time to first tool call from 1.914 to 1.364 seconds (**1.40×**).

Dynamic success on LIBERO-MAX Lite-PRO was 158/240 (65.8%) for PyRUA Coder Harness and 172/240 (71.7%) for PyRUA-Duplex+Coder. [See the eight interventions](https://dagroup-pku.github.io/pyrua-duplex/read.html#max-chart).

### LIBERO-MAX · All eight interventions and paired baselines

For each event, we report the better of two measured Duplex success rates, with its paired baseline and timing. Each overall score comes from a complete run and is calculated separately. The event rows can come from different runs.

Each evaluation used 240 layouts, with and without an intervention, for each harness. All scheduled cases count, including those where the event did not occur. We break ties using lower mean Duplex time. Times include failed attempts.

### LIBERO-Long and the four-suite evaluation

On LIBERO-Long, Duplex raised task success from **38/50 (76.0%) to 39/50 (78.0%, +2.0 pp)** while cutting time to first tool call from **1.504 to 0.865 seconds (1.74×)** and mean episode time from **45.71 to 36.34 seconds (1.26×)**, saving 9.37 seconds per trial.

Across four LIBERO suites (20 tasks), both harnesses solved **19 of 20 (95.0%)** tasks. Mean episode time fell from 15.58 to 12.56 seconds (**1.24×**, TTFA **1.68×**; up to **1.59×** end-to-end and **1.87×** TTFA with pipelined streaming).

The timing and success rates above come from simulation. The Franka trials demonstrate voice interaction on hardware.

## Resources

These experiments use [PyRUA-Coder 1.0](https://dagroup-pku.github.io/PyRUA-Lean/coder/). The [base model paper](https://arxiv.org/abs/2612.17172) describes how the agent learns to control robots through code.

### Run a LIBERO episode

For a checkout with Duplex support, configure LIBERO and SAM 3, then start an OpenAI-compatible PyRUA-Coder server. This example assumes both services are local. The command runs PyRUA-Duplex+Coder. To run PyRUA Coder Harness with the same model, remove `--duplex` and choose a different output directory.

```bash
pyrualean play --robot libero_xpl \
  --suite libero_goal --task 0 --seed 40 \
  --model PyRUA-Coder-1.0 \
  --base-url http://127.0.0.1:30000/v1 \
  --sam3-endpoint 127.0.0.1:8455 \
  --out runs/duplex-example --duplex
```

### Download the benchmark summaries

These JSON files contain the paired measurements behind all simulation benchmarks above. Each pair uses the same model weights and task layout.

## Citation

If you use the Duplex runtime or its evaluation, please cite this research preview. For the underlying model, please also cite PyRUA-Coder 1.0.

```bibtex
@misc{zhang2026pyruaduplex,
  title  = {{PyRUA-Duplex}},
  author = {Zhang, Yintianrun and
            Zhang, Kewei and
            Huang, Wenbo and
            Lv, Guodong and
            Si, Ruiyang and
            Huang, Ye and
            Gong, Shukai and
            Ruan, Feixiang and
            Huang, Jiayu and
            Chen, Hao and
            Liu, Yichen and
            Deng, Yufan and
            Zhou, Daquan},
  year   = {2026},
  note   = {Research preview, DAGroup, Peking University},
  url    = {https://dagroup-pku.github.io/pyrua-duplex/}
}
```

### PyRUA-Coder 1.0 · Base model

Ruiyang Si et al. [PyRUA-Coder 1.0: Towards a Real-Time Open-World Robot-Use Agent](https://arxiv.org/abs/2612.17172) (2026).

```bibtex
@article{pyruacoder2026,
  title   = {{PyRUA-Coder} 1.0: Towards a Real-Time Open-World Robot-Use Agent},
  author  = {Si, Ruiyang and
            Lv, Guodong and
            Huang, Jiayu and
            Wang, Haoqing and
            Zhang, Xiaoyi and
            Zhang, Kewei and
            Ruan, Feixiang and
            Zhang, Yintianrun and
            Deng, Yufan and
            Liu, Yichen and
            Huang, Xu and
            Huang, Ye and
            Zhang, Yihao and
            Chen, Hao and
            Gong, Shukai and
            Wang, Duomin and
            Feng, Haiwen and
            Li, Xiuyu and
            Dong, Zhen and
            Zhou, Daquan},
  journal = {arXiv preprint arXiv:2612.17172},
  year    = {2026},
  url     = {https://arxiv.org/abs/2612.17172}
}
```
