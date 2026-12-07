import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

// 打包 Windows 便携版：单文件 index.html + 双击启动脚本 + 说明
const root = process.cwd();
const outDir = path.join(root, 'release', 'TideFront-Windows');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const single = path.join(root, 'dist-single', 'index.html');
if (!fs.existsSync(single)) throw new Error('缺少 dist-single/index.html，先跑 npm run build:single');
fs.copyFileSync(single, path.join(outDir, 'index.html'));

fs.writeFileSync(
  path.join(outDir, 'Play-TideFront.cmd'),
  '@echo off\r\n' +
    'rem 潮汐前线：海岸堡垒 —— 便携版启动器\r\n' +
    'start "" "%~dp0index.html"\r\n' +
    'exit\r\n',
  'utf8'
);

fs.writeFileSync(
  path.join(outDir, 'README.txt'),
  [
    '潮汐前线：海岸堡垒 · Tide Front: Coast Bastion',
    '',
    '【怎么玩】',
    '1) 双击 Play-TideFront.cmd（会用默认浏览器打开游戏）',
    '2) 或者直接双击 index.html',
    '',
    '整个游戏就是一个 index.html 文件，无需安装、无需联网。',
    '需要支持 WebGL 2 的浏览器：Edge / Chrome / Firefox / Safari 15+。',
    '',
    '【操作】',
    '· 点底部炮塔卡 → 点地图上的圆形基座建塔',
    '· 点已建好的塔打开面板：升级 / 选分支 / 出售 / 设目标优先级',
    '· 拖动平移视角，滚轮缩放，双击空白复位',
    '· 快捷键：1-6 选塔，Q/W/E 技能，F 呼叫下一波，R 复位，Space 暂停，Esc 取消',
    '',
    '【提示】',
    '· 潮汐只在波次边界改变进攻路线，注意 HUD 上的潮汐预告',
    '· 每 4 波会给出三选一战术强化',
    '· 存档写在浏览器 localStorage 里，换浏览器不会带过去',
    '',
    'MIT License · (c) 2026 ax2',
    '',
  ].join('\r\n'),
  'utf8'
);

const zip = path.join(root, 'release', 'TideFront-Windows.zip');
fs.rmSync(zip, { force: true });
execSync(
  `powershell -NoProfile -Command "Compress-Archive -Path '${outDir.replace(/'/g, "''")}\\*' -DestinationPath '${zip.replace(/'/g, "''")}' -Force"`,
  { stdio: 'inherit' }
);
console.log('OK', zip, (fs.statSync(zip).size / 1024 / 1024).toFixed(2) + ' MB');
