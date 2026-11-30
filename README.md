# Score Glow

把双手钢琴 MIDI 变成带声音的五线谱动画。每个起奏音符对应一颗光球，左手暖金色，右手淡紫色。镜头顺着谱行移动，曲名使用操作系统可用的手写样式字体，最终回退到系统默认的 cursive 字体。

[![《Evening Walk》示例画面，紫色和金色光球跳跃时拖出连接符头的弧形光线](docs/evening-walk-light-trails.png)](https://github.com/CloudVSnow/score-glow-template/releases/download/v0.1.0/evening-walk.mp4)

[下载原创示例《Evening Walk》](https://github.com/CloudVSnow/score-glow-template/releases/download/v0.1.0/evening-walk.mp4) · [Agent 复现指南](AGENTS.md)

## 直接交给 Agent

把仓库地址和下面这句话发给能访问本地文件、运行终端的 Agent。无需提前安装任何 Agent 技能。

> 请用 https://github.com/CloudVSnow/score-glow-template 制作《月光》的钢琴光球动画。先读 README 和 AGENTS.md，检查环境和素材，能做的步骤直接做。缺什么再问我，最后给我成片。

接下来用对话回答 Agent 的问题即可。有可用钢琴 MIDI 就发文件或本地路径。只有曲名时，Agent 会先找可用版本，找不到再请你提供 MIDI。模板用 MIDI 自动合成钢琴音轨、排五线谱和生成光球动画。

如果当前聊天没有终端权限，请把同一句话发给有本地终端的 Agent。Agent 会在发现缺少系统工具时说明要安装哪一项。项目依赖、浏览器下载和渲染由 Agent 在项目目录执行。

## 手动快速启动

安装下方系统依赖，并配置 FluidSynth 和 SoundFont 后，在仓库根目录运行：

```bash
npm ci
npm run setup
npm run doctor
npm run demo
```

用自己的曲子时，把 `.mid` 放进 `input/`，运行 `npm run make`，成片写到 `out/`。

## 系统依赖

Windows x64 已实测。测试基准为 Node.js 24.22.1、npm 11.19.1、Python 3.13.16、FluidSynth 2.6.3 和 FFmpeg 9.0.2。macOS 和 Linux 可按同一接口安装依赖，需要自行跑通 demo 验证。

| 工具 | 安装或获取方式 | 检查方法 |
|---|---|---|
| Node.js 和 npm | [Node.js 24 LTS](https://nodejs.org/en/download) | `node --version`、`npm --version` |
| Python 3.13 | [Python 安装包](https://www.python.org/downloads/)，Windows 安装时把 Python 加入 PATH | `python --version` 或 `python3 --version` |
| FluidSynth | [官方发行包](https://github.com/FluidSynth/fluidsynth/releases)，Windows 解压后保留 bin 目录的 DLL | `fluidsynth --version` |
| FFmpeg 和 ffprobe | [FFmpeg 官方下载入口](https://ffmpeg.org/download.html)，把含两个程序的目录加入 PATH | `ffmpeg -version`、`ffprobe -version` |
| 钢琴 SoundFont | 准备 GM 钢琴 `.sf2`，示例验证用 [TimGM6mb](https://packages.debian.org/stable/timgm6mb-soundfont) | `SOUNDFONT_PATH` 设为文件绝对路径 |

PowerShell 示例。把路径替换成自己机器上的位置：

```powershell
$env:FLUIDSYNTH_PATH = 'C:\Tools\FluidSynth\bin\fluidsynth.exe'
$env:SOUNDFONT_PATH = 'C:\Tools\SoundFonts\TimGM6mb.sf2'
```

在 macOS 或 Linux 中，把路径填进 shell 环境：

```bash
export SOUNDFONT_PATH="/absolute/path/to/piano.sf2"
```

FluidSynth 可在 PATH 中找到时，省略 `FLUIDSYNTH_PATH`。`PYTHON`、`FFMPEG_PATH` 和 `FFPROBE_PATH` 可指定各自的可执行文件绝对路径。Debian 和 Ubuntu 可通过包管理器安装 FFmpeg、FluidSynth、TimGM6mb 与 Python venv。macOS 可用 Homebrew 安装 Python、FFmpeg 和 FluidSynth，再单独准备 SoundFont。

Windows 也可从 Debian 下载 [`timgm6mb-soundfont_1.3-5_all.deb`](https://deb.debian.org/debian/pool/main/t/timgm6mb-soundfont/timgm6mb-soundfont_1.3-5_all.deb)。在单独的临时目录解压，再将 `SOUNDFONT_PATH` 指向解压出的 `usr/share/sounds/sf2/TimGM6mb.sf2`。

```powershell
tar -xf timgm6mb-soundfont_1.3-5_all.deb data.tar.xz
tar -xf data.tar.xz
$env:SOUNDFONT_PATH = (Resolve-Path 'usr/share/sounds/sf2/TimGM6mb.sf2').Path
```

## 从零跑示例

`npm ci` 安装仓库锁定的本地 Remotion 4.0.539、Remotion CLI、React 和 Verovio 6.4.1。无需全局 Remotion。首次运行需要网络以下载 npm 依赖、Python 依赖及浏览器。`setup` 会在仓库内创建 `.venv`，安装 Mido 1.3.3 和 packaging 25.0，并调用项目内 Remotion CLI 的 `browser ensure` 获取 Chrome Headless Shell。`doctor` 一次列出缺少的工具、音色和项目环境，必要项齐全后再检查浏览器。安装 Node.js 后，可在执行 `npm ci` 前用 `node scripts/workflow.mjs doctor` 检查。

`demo` 用代码现场生成原创钢琴练习曲《Evening Walk》的 MIDI，排版两行五线谱，合成纯钢琴音频，并导出 `out/evening-walk.mp4`。使用 ffprobe 检查 1920×1080、60 fps、预期帧数和音频时长。

`npm run dev` 可以在生成资产后打开 Remotion Studio，查看 `ScoreGlow` 合成。

## 把 MIDI 放进 input/

完成安装后，把 `.mid` 或 `.midi` 放进 `input/`，文件名就是画面上的曲名。

```bash
npm run make
```

这会依次处理目录里已经复制完成的 MIDI，将 1080p、60 fps 的 MP4 存到 `out/`。想在投放后自动开始，启动 `npm run watch` 并保持终端打开。它会检查文件大小和修改时间是否稳定，再按顺序处理。按 Ctrl+C 停止。已有同名成片时会跳过，重新制作时使用新文件名，或用下方命令另指定输出路径。

## 手动指定文件和设置

```bash
npm run build:video -- --midi ./input/piano.mid --title "My Piano Piece" --out ./out/piano.mp4
```

输入支持拍点制的 Standard MIDI File 格式 0 和 1。模板读取 MIDI 的拍号及速度变化，支持 3/4、6/8、5/4 等常见拍号。没有拍号事件时默认 4/4。MIDI 使用 General MIDI Acoustic Grand Piano，程序号为 0。

两条含音符的轨默认按右手、左手处理。只有一条轨时，程序会尝试利用 MIDI 通道区分谱表，或以中央 C 为界按音高分配。后者是排谱估计，实际左右手交叉时应使用分轨 MIDI。可用 `--swap-hands` 对换谱表，`--split-pitch 60` 调整按音高分配的分界点。

音轨和光球以原始 MIDI 起奏时间为准，谱面按三十二分音符网格近似排版。复杂连音、自由速度或极密的重复音可能需要先整理 MIDI。MP3、WAV 等录音需要先转录成 MIDI。模板用 MIDI 合成钢琴声。

可用 `--fps 30` 或 `--fps 60` 选择帧率，用 `--bars-per-line 2..8` 选择每行小节数。输出与 Studio 使用生成的谱面、时间表和钢琴音频。当前一次运行处理一首曲子，请依次执行构建。

## 代码与第三方软件

模板代码与原创示例生成代码使用 MIT。Remotion、Verovio、FluidSynth、FFmpeg 和 SoundFont 适用各自的条款，系统字体由本机提供。

- [Remotion 许可 FAQ](https://www.remotion.dev/docs/license/faq)
- [Verovio](https://github.com/rism-digital/verovio)
- [FluidSynth](https://github.com/FluidSynth/fluidsynth)
- [FFmpeg 法律说明](https://ffmpeg.org/legal.html)
- [TimGM6mb Debian 许可说明](https://metadata.ftp-master.debian.org/changelogs/main/t/timgm6mb-soundfont/timgm6mb-soundfont_1.3-5_copyright)
