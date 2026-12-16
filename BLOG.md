# PyRUA-Duplex

Letting robots think, act, and change their minds in real time

Yintianrun Zhang · Kewei Zhang · Wenbo Huang · Guodong Lv · Ruiyang Si · Ye Huang · Shukai Gong · Feixiang Ruan · Jiayu Huang · Hao Chen · Yichen Liu · Daquan Zhou

DAGroup, Peking University · December 2026

[Read the article](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html) · [Open the editor](https://ytr-zhang.github.io/pyrua-duplex-preview/)

[Watch the paired goal change](assets/redirect.mp4)

Both runs use the same PyRUA-Coder 1.0 weights and robot tools. The markers show when each harness receives the new instruction at its tenth LIBERO simulation step.

Imagine asking a robot to put a wine bottle on top of a drawer. The arm starts reaching. A moment later you change your mind. *“Actually, put the bowl on the stove.”*

With **PyRUA Coder Harness**, the gripper keeps reaching for the bottle. The robot takes **19 more steps** on the old task before the current block of code finishes. With **PyRUA-Duplex+Coder**, it takes **none**.

Both robots eventually put the bowl on the stove. If we had only checked the final state, we would have missed the difference.

We built **PyRUA-Duplex** to give a robot a chance to reconsider a program while it’s running. We changed how the robot executes code and handles feedback, keeping the 27B [PyRUA-Coder 1.0](https://dagroup-pku.github.io/PyRUA-Lean/coder/) model and robot tools fixed.

## On the real robot

[Watch the four-part reel with original audio](assets/real-voice.mp4)

0:00 Pen handover · 0:19 Two-arm coordination · 0:48 Bottle handover · 1:21 Change of goal

## Why wait for a whole program?

A coding agent controls a robot by writing Python. A typical turn might locate a bottle, compute a grasp, and move the gripper. In the original runtime, the model finishes writing the entire cell before the robot can run its first line. Once that cell starts, a new instruction has to wait its turn.

There are two places to save time here. We can start useful work as soon as a statement is complete. And we can stop doing work as soon as it becomes obsolete.

![When the goal changes](assets/pipeline_duplex.svg)

[Replay the interactive diagram](https://ytr-zhang.github.io/pyrua-duplex-preview/#pipeline)

### Act while thinking

Suppose the model starts writing `robo.locate("wine bottle")`. As soon as the object name is clear, we can start looking for it in the current image. When the parser has a complete Python statement, the runtime can execute it while the model writes the next one. If the model takes longer to finish the cell, the robot can spend some of that time moving.

### See while moving

The bottle may shift between the first image and the grasp. Our **non-privileged target tracking** uses RGB-D and SAM3 to estimate where it moved. In LIBERO, the tracker checks every four control steps and adjusts the ongoing reach for small shifts.

**Zero privileged state for target poses.** The policy receives no simulator-provided target position, velocity or displacement vector. See the [observation protocol](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/PYRUA_DUPLEX.md#observations) for the inputs used by the host.

### Know when to stop

A request for the bowl changes the task itself. Now tracking the bottle more accurately won’t help. Duplex interrupts the current action, cancels outstanding generation, and tells the next turn what actually ran. A line of code that the model wrote but never executed shouldn’t convince it that it’s holding a bottle.

We call this *full-duplex execution*. The runtime can take in feedback while the robot acts. A new goal can start a fresh model turn using an ordinary streaming API. We can do this without training the model to accept new inputs mid-generation.

## What if nobody says anything?

In the moving-bowl replay, the bowl slides about 5.7 cm while the gripper approaches. Neither robot gets a message about it. Look at where the fingers close on the first attempt.

[Moving target](assets/moving.mp4) · [Grasp slip](assets/slip.mp4) · [Pause signal](assets/pause.mp4) · [Static scene](assets/static.mp4)

### Sometimes the robot caused the change

One of our first trackers would interrupt a successful grasp. It saw the bowl leave the table and concluded that the target had disappeared. In a sense it was right. The robot had just picked it up.

We now retire the bowl’s tabletop location after a confirmed grasp, while continuing to track the destination. The same distinction matters for a slip. An empty gripper closing to push a drawer can look just like fingers closing around an object that fell out. We check whether the gripper was holding something first.

## How quickly can the robot switch goals?

Across 15 paired redirects, both harnesses solved **14 of 15** tasks. The difference was visible much earlier. After the instruction changed, PyRUA Coder Harness took another 15.6 steps on average in the old cell. PyRUA-Duplex+Coder took **zero**.

When the target moved, both harnesses solved **12 of 15** trials. Duplex was faster in all nine pairs where both succeeded. Across all 15 pairs, median episode time fell from 19.39 to **9.04 seconds**.

How often did the robot finish without closing the gripper a second time? In a [post-hoc analysis](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/PYRUA_DUPLEX.md#rt-bench) of the recorded actions, Duplex solved **12 of 15** trials with one close cycle. The baseline solved **0 of 15** that way.

### RT-Bench · All five scenarios and scoring

[Explore RT-Bench results](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#reaction)

We count a new close cycle when the gripper switches from open to close. Holding or repeating the close command adds no cycle. This is a retry measure. Contact quality on the first grasp was not scored. [Per-episode measurements](https://github.com/DAGroup-PKU/PyRUA-Lean/blob/Duplex/docs/benchmarks/rt_bench_3seed_pairs.jsonl)

After a slip, the mean number of extra steps fell from 11.47 to 5.67. Duplex recovered in 14 of 15 trials and the baseline in 15 of 15.

RT-Bench runs in LIBERO. Each runtime sees the same ten static tasks and five tasks per intervention, each with three matching seeds. Each runtime ran 90 episodes. Task success uses the simulator’s final task check. We count control calls made during a simulated pause separately.

For a redirect we count completed simulation steps in the original cell after the instruction changes. Reaction time ends at the first measured tool call in a later cell, including perception calls. The mean uses episodes with that timing recorded. The 0.2 ms label in the redirect trace refers to software cancellation. None of these measurements establishes a physical stopping time.

The benchmark injects text updates and pause signals. For a slide or a drop it changes the simulated object without telling the policy. In the 1.5-second pause test, mean action calls during the active signal were 12.27 for PyRUA Coder Harness and 0 for PyRUA-Duplex+Coder. The simulator supplies the signal directly, so this test says nothing about hand detection.

## Faster on all ten core RoboDojo tasks

Take block stacking. Both harnesses succeeded on every layout. Duplex cut mean policy time from 78.7 to 45.8 seconds, saving **33 seconds per trial** with the same model.

[Stack blocks](assets/stack.mp4) · [Conveyor pick](assets/conveyor.mp4) · [Cover blocks](assets/cover.mp4)

Across 100 paired trials, mean policy time fell from **121.9 to 83.6 seconds**. Duplex solved 81 tasks within budget, up from 79. In the larger evaluation, 24 of the 25 tasks with complete results also ran faster on average.

[Compare policy and end-to-end times](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#transfer)

### RoboDojo · Compare the core tasks and the larger evaluation

The larger evaluation has complete results for 25 of 54 tasks, including the ten above. Mean policy time fell from 174.7 to 132.1 seconds. At the finish check, PyRUA Coder Harness succeeded on 120 of 250 trials and PyRUA-Duplex+Coder on 117.

[Compare all completed RoboDojo tasks](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#dojo-chart)

### Earlier three-layout comparison and warm-up protocol

The videos above come from an earlier three-layout evaluation. Its first layout included one-time compilation. Among 14 warm pairs where both runs succeeded, average policy time fell from 89.21 to 62.00 seconds. The table below reports finish counts across all three layouts and mean policy time on the last two.

## What if someone moves the plate?

Once the robot has picked up the bowl, it can keep its grasp and adjust where it lets go. In LIBERO-MAX trials where the destination moved, Duplex succeeded **14 out of 30** times, up from 5. Across all eight types of intervention, it solved **14 more tasks** in the best complete run.

Dynamic success on LIBERO-MAX Lite-PRO was 158/240 (65.8%) for PyRUA Coder Harness and 172/240 (71.7%) for PyRUA-Duplex+Coder. [See the eight interventions](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#max-chart).

### LIBERO-MAX · All eight interventions and paired baselines

For each event, we report the better of two measured Duplex success rates, with its paired baseline and timing. Each overall score comes from a complete run and is calculated separately. The event rows can come from different runs.

Each evaluation used 240 layouts, with and without an intervention, for each harness. All scheduled cases count, including those where the event did not occur. We break ties using lower mean Duplex time. Times include failed attempts.

### LIBERO-Long and the four-suite evaluation

On LIBERO-Long, the first tool call came **0.65 seconds earlier** and episodes finished **4.12 seconds sooner** on average. The comparison uses the complete run with higher Duplex success across two paired evaluations.

In a separate test across four LIBERO suites, both harnesses solved 19 of 20 tasks. Mean episode time fell from 15.58 to 12.56 seconds.

The timing and success rates above come from simulation. The hardware reel shows how a person can steer the robot during a task.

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

These JSON files contain the measurements behind the comparisons, including both evaluations for LIBERO-MAX and LIBERO-Long. Each pair uses the same model weights and task layout.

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
            Zhou, Daquan},
  year   = {2026},
  note   = {Research preview, DAGroup, Peking University},
  url    = {https://ytr-zhang.github.io/pyrua-duplex-preview/}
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
