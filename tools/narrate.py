#!/usr/bin/env python3
"""给演示视频补中文旁白。

Playwright 的 recordVideo 只录画面，不录 WebAudio，所以这里用 edge-tts 生成
分段旁白，按时间轴对齐后与视频合成。用法：

    python tools/narrate.py

依赖：pip install edge-tts；ffmpeg 取 node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe
"""

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
VOICE_DIR = ROOT / "shots" / "video" / "voice"
RAW_VIDEO = ROOT / "shots" / "video" / "demo-raw.webm"
OUT_VIDEO = ROOT / "docs" / "demo.mp4"
FFMPEG = ROOT / "node_modules" / "@ffmpeg-installer" / "win32-x64" / "ffmpeg.exe"
VOICE = "zh-CN-YunyangNeural"  # 专业男声，吐字清楚
RATE = "+6%"

# (开始秒数, 文本) —— 按 tools/demo.mjs 的操作节奏对齐
LINES = [
    (0.8, "《潮汐前线：海岸堡垒》，一款全程序化生成的三维沙滩塔防。"),
    (7.0, "进入战役。先在礁石弯道和交叉路口，把防线铺开。"),
    (12.5, "点选炮台，能看到五级成长和两条分支。这里走穿甲连射路线。"),
    (22.5, "开波之后，海兽沿地面航线推进。潮汐切换时，进攻路线也会跟着变。"),
    (30.0, "空袭要先划出打击范围，再确认落下；寒冰脉冲则用来拖住成群的敌人。"),
    (38.0, "第五波，巨型寄居蟹登场。顶部是它的专属血条，装甲阶段会切换弱点。"),
    (46.0, "每四波弹出一次战术强化，三选一，并且叠加有上限。"),
    (51.5, "磁轨、电弧与雷达协同布防。守住海岸，就是这一局的目标。"),
]


def probe_duration(path: Path) -> float:
    out = subprocess.run(
        [str(FFMPEG), "-hide_banner", "-i", str(path)],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stderr
    for line in out.splitlines():
        if "Duration:" in line:
            h, m, s = line.split("Duration:")[1].split(",")[0].strip().split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(f"无法读取时长: {path}")


async def main() -> None:
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    clips = []
    for i, (start, text) in enumerate(LINES):
        path = VOICE_DIR / f"line{i:02d}.mp3"
        await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(path))
        dur = probe_duration(path)
        clips.append({"start": start, "dur": round(dur, 2), "text": text, "file": path.name})
        print(f"{i:02d}  {start:5.1f}s + {dur:4.2f}s  {text}")

    overlaps = [
        (a, b) for a, b in zip(clips, clips[1:])
        if a["start"] + a["dur"] > b["start"] - 0.15
    ]
    if overlaps:
        print("警告：以下相邻旁白可能重叠：")
        for a, b in overlaps:
            print(f"  {a['start']}+{a['dur']:.2f} 与 {b['start']} 重叠")

    (VOICE_DIR / "timeline.json").write_text(
        json.dumps(clips, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # 每条旁白延迟到自己的时间点，再混成一条音轨；整体轻微压限避免爆音。
    inputs = []
    filters = []
    for i, c in enumerate(clips):
        inputs += ["-i", str(VOICE_DIR / c["file"])]
        # 输入 0 是原始视频，音频片段从 1 开始编号
        filters.append(f"[{i + 1}:a]adelay={int(c['start'] * 1000)}|{int(c['start'] * 1000)},volume=1.5[a{i}]")
    mix_inputs = "".join(f"[a{i}]" for i in range(len(clips)))
    filters.append(f"{mix_inputs}amix=inputs={len(clips)}:duration=longest:dropout_transition=0,alimiter=limit=0.95[aout]")

    cmd = [str(FFMPEG), "-hide_banner", "-loglevel", "error", "-i", str(RAW_VIDEO)]
    cmd += inputs
    cmd += [
        "-filter_complex", ";".join(filters),
        "-map", "0:v:0", "-map", "[aout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "21",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart", "-y", str(OUT_VIDEO),
    ]
    subprocess.run(cmd, check=True)
    print("输出:", OUT_VIDEO)


if __name__ == "__main__":
    asyncio.run(main())
