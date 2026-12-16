# PyRUA-Duplex

Letting robots think, act, and change their minds in real time

Yintianrun Zhang · Kewei Zhang · Wenbo Huang · Guodong Lv · Ruiyang Si · Shukai Gong · Ye Huang · Feixiang Ruan · Jiayu Huang · Hao Chen · Daquan Zhou

DAGroup, Peking University · December 2026

[Read the article](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html) · [Open the editor](https://ytr-zhang.github.io/pyrua-duplex-preview/)

[Watch the paired goal change](assets/redirect.mp4)

Both runs use the same PyRUA-Coder 1.0 weights and robot tools. The markers show when each harness receives the new instruction at its tenth LIBERO simulation step.

Imagine asking a robot to put a wine bottle on top of a drawer. The arm starts reaching. A moment later you change your mind. *“Actually, put the bowl on the stove.”*

With **PyRUA Coder Harness**, the gripper keeps reaching for the bottle. The robot takes **19 more steps** on the old task before the current block of code finishes. With **PyRUA-Duplex+Coder**, it takes **none**.

Both robots eventually put the bowl on the stove. If we had only checked the final state, we would have missed the difference.

We built **PyRUA-Duplex** to give a robot a chance to reconsider a program while it’s running. We changed how the robot executes code and handles feedback, keeping the 27B [PyRUA-Coder 1.0](https://dagroup-pku.github.io/PyRUA-Lean/coder/) model and robot tools fixed.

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

## How much does interruption help?

In 15 paired goal changes, both runtimes solved **14 of 15** tasks. PyRUA Coder Harness continued the old cell for an average of **15.6 simulation steps** after the update. PyRUA-Duplex+Coder took **zero** additional steps in that cell.

Stopping old work and starting new work are different events. The first tool call in a later cell still took **0.86 seconds** on average with PyRUA-Duplex+Coder, compared with **1.38 seconds** with PyRUA Coder Harness. That call can be a perception query. The arm may move later.

[Explore RT-Bench results](https://ytr-zhang.github.io/pyrua-duplex-preview/read.html#results)

The moving-target runs tell a different story. Both methods solved 12 of 15. Median episode time fell from **19.39 to 9.04 seconds**. After a slip, PyRUA-Duplex+Coder roughly halved the steps spent finishing the old motion, yet solved one fewer task. Catching a mistake earlier doesn’t guarantee a successful retry.

### What counts as a step, a response, or a success?

RT-Bench runs in LIBERO. Each runtime sees the same ten static tasks and five tasks per intervention, each with three matching seeds. Each runtime ran 90 episodes. Task success uses the simulator’s final task check. We count control calls made during a simulated pause separately.

For a redirect we count completed simulation steps in the original cell after the instruction changes. Reaction time ends at the first measured tool call in a later cell, including perception calls. The mean uses episodes with that timing recorded. The 0.2 ms label in the redirect trace refers to software cancellation. None of these measurements establishes a physical stopping time.

The benchmark injects text updates and pause signals. For a slide or a drop it changes the simulated object without telling the policy. In the 1.5-second pause test, mean action calls during the active signal were 12.27 for PyRUA Coder Harness and 0 for PyRUA-Duplex+Coder. The simulator supplies the signal directly, so this test says nothing about hand detection.

## Does it help on longer tasks?

We also compared the two runtimes on ten RoboDojo tasks in Isaac Sim. Across three layouts per task, PyRUA-Duplex+Coder took less policy time on **28 of 30** pairs. It finished successfully on 25 layouts, compared with 23 for PyRUA Coder Harness.

[Stack blocks](assets/stack.mp4) · [Conveyor pick](assets/conveyor.mp4) · [Cover blocks](assets/cover.mp4)

Could a failed episode look fast because it ended early? We looked separately at the 14 pairs where both runs succeeded after warm-up. Mean policy time fell from **89.21 to 62.00 seconds**. These runs include changes to camera rendering and how we batch motion commands. The comparison measures the whole runtime.

### See all ten RoboDojo tasks

Each entry covers three matching layouts. Warm time averages the last two, excluding the first layout’s one-time compilation. Success uses the benchmark’s finish check on all three.

### Where the gains get smaller

In a separate 20-task LIBERO evaluation, each runtime solved 19 tasks. Mean episode time fell from 15.58 to 12.56 seconds. A LIBERO-MAX pilot was more mixed. On dynamic trials both solved 22 of 40, with mean times of 37.82 and 36.35 seconds. On their unperturbed counterparts, PyRUA Coder Harness solved 25 and PyRUA-Duplex+Coder solved 22.

All of these comparisons are in simulation. Our next question is how reliably a physical arm can switch goals when sensing, communication, and braking each take time.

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

We report the per-scenario counts in the simulation summaries at revision `54b1c68`. The RT-Bench file has 30 static pairs and 15 pairs per intervention. The replays show individual examples.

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
            Gong, Shukai and
            Huang, Ye and
            Ruan, Feixiang and
            Huang, Jiayu and
            Chen, Hao and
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
