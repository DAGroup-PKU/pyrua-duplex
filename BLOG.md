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

The bottle may shift between the first image and the grasp. During an approach, a visual tracker checks color and depth every four control steps. With a **20 Hz** simulated control loop, that gives us a **5 Hz** visual update. For small shifts, it updates the target of the ongoing motion. The instruction is still right. Only the coordinates have changed.

### Know when to stop

A request for the bowl changes the task itself. Now tracking the bottle more accurately won’t help. Duplex interrupts the current action, cancels outstanding generation, and tells the next turn what actually ran. A line of code that the model wrote but never executed shouldn’t convince it that it’s holding a bottle.

We call this *full-duplex execution*. The runtime can take in feedback while the robot acts. A new goal can start a fresh model turn using an ordinary streaming API. We can do this without training the model to accept new inputs mid-generation.

## What if nobody says anything?

In the moving-bowl replay, the bowl slides about 5.7 cm while the gripper approaches. Neither robot gets a message about it. Look at where the fingers close on the first attempt.

[Moving target](assets/moving.mp4) · [Grasp slip](assets/slip.mp4) · [Pause signal](assets/pause.mp4) · [Static scene](assets/static.mp4)

### Sometimes the robot caused the change

One of our first trackers would interrupt a successful grasp. It saw the bowl leave the table and concluded that the target had disappeared. In a sense it was right. The robot had just picked it up.

We now retire the bowl’s tabletop location after a confirmed grasp, while continuing to track the destination. The same distinction matters for a slip. An empty gripper closing to push a drawer can look just like fingers closing around an object that fell out. We check whether the gripper was holding something first.

## What if the destination moves?

Suppose the robot has picked up the bowl when someone moves the plate. The grasp is still good. What needs to change is where the robot lets go.

On this type of intervention, PyRUA-Duplex+Coder completed **13 of 30** tasks in the latest LIBERO-MAX run. PyRUA Coder Harness completed **5 of 30**. Across four configurations, Duplex consistently solved **8 to 10 more** of these cases.

[Explore all four LIBERO-MAX runs and eight interventions](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#max)

The gains depend on what changed. With v3.3, Duplex solved three more camera shifts, but three fewer target relocations. Across all 240 dynamic trials it finished **4.33 seconds sooner** on average and solved one more task. The v3 configuration showed the largest number of dynamic solves, **172 of 240** against 158.

### Compare all four runs, including unperturbed trials

Each run pairs two harnesses on 240 layouts with and without a scheduled intervention. That gives 960 episodes per run. Scores include every scheduled case, even when the intervention did not fire. We use the benchmark evaluator at episode end.

The four runs reuse the evaluation design. We compare each configuration with its paired baseline and keep their results separate.

## How much does interruption help?

When a new instruction arrives, how far does the arm continue down the old path? In 15 paired trials, PyRUA Coder Harness ran the old cell for an average of **15.6 more simulation steps**. With PyRUA-Duplex+Coder, the old cell took **no further steps**.

The next tool call came **0.52 seconds earlier** on average. That call can be a perception query, so the arm may start moving later.

[Explore RT-Bench results](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#reaction)

The moving-target runs tell a different story. Both methods solved 12 of 15. Median episode time fell from **19.39 to 9.04 seconds**. After a slip, PyRUA-Duplex+Coder roughly halved the steps spent finishing the old motion, yet solved one fewer task. Catching a mistake earlier doesn’t guarantee a successful retry.

### What counts as a step, a response, or a success?

RT-Bench runs in LIBERO. Each runtime sees the same ten static tasks and five tasks per intervention, each with three matching seeds. Each runtime ran 90 episodes. Task success uses the simulator’s final task check. We count control calls made during a simulated pause separately.

For a redirect we count completed simulation steps in the original cell after the instruction changes. Reaction time ends at the first measured tool call in a later cell, including perception calls. The mean uses episodes with that timing recorded. The 0.2 ms label in the redirect trace refers to software cancellation. None of these measurements establishes a physical stopping time.

The benchmark injects text updates and pause signals. For a slide or a drop it changes the simulated object without telling the policy. In the 1.5-second pause test, mean action calls during the active signal were 12.27 for PyRUA Coder Harness and 0 for PyRUA-Duplex+Coder. The simulator supplies the signal directly, so this test says nothing about hand detection.

## Where does Duplex save the most time?

The clearest example is stacking blocks. Both harnesses finished all ten layouts, but PyRUA-Duplex+Coder cut mean policy time from **78.7 to 45.8 seconds**. The task took about 33 fewer seconds of policy time with the same success rate.

[Stack blocks](assets/stack.mp4) · [Conveyor pick](assets/conveyor.mp4) · [Cover blocks](assets/cover.mp4)

[Compare all completed RoboDojo tasks](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#dojo-chart)

Across the ten core RoboDojo tasks, Duplex reduced mean policy time on **all ten**. The average fell from 121.9 to 83.6 seconds. Including simulator overhead, the average fell from 160.3 to 118.0 seconds. The number of tasks solved within budget rose from 79 to 81 out of 100.

The broader evaluation currently covers **25 of 54 tasks** with all ten layouts paired. Mean policy time fell on **24 of 25** tasks. On this larger set, finish success was slightly lower with Duplex (117 vs. 120 of 250). Only completed task pairs enter these numbers.

### Earlier three-layout comparison and warm-up protocol

The videos above come from an earlier three-layout evaluation. Its first layout included one-time compilation. Among 14 warm pairs where both runs succeeded, average policy time fell from 89.21 to 62.00 seconds. The table below reports finish counts across all three layouts and mean policy time on the last two.

### Do faster starts carry through to the end?

On LIBERO-Long v3.3 the first tool call came **0.68 seconds earlier** and episodes finished **5.75 seconds sooner** on average. Duplex solved 75 of 100 trials, four fewer than the baseline. On a separate 20-task LIBERO evaluation, both solved 19 tasks and mean time fell from 15.58 to 12.56 seconds.

These simulations measure the complete runtime, including perception, scheduling and rendering changes. The hardware reel illustrates interaction. A controlled measurement of physical response time would also need to account for sensing, communication and braking.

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

The plots use the [archived simulation summaries](https://github.com/DAGroup-PKU/PyRUA-Lean/tree/ef960ce685003f88fc3c767504f19390a4f6b075/docs/benchmarks) at revision `ef960ce`. Every comparison pairs the same PyRUA-Coder 1.0 weights and task layouts. Each video is a selected example.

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
