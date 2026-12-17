#!/usr/bin/env node
/**
 * HexRiff iOS 原生工程一键初始化与权限注入脚本（幂等，可重复运行）
 *
 * 功能：
 * 1. 如尚未生成 src-tauri/gen/apple，则自动执行 `npx @tauri-apps/cli@^2 ios init`
 * 2. 自动向 iOS Info.plist 注入：
 *    - UIBackgroundModes = ["audio"]（锁屏与后台持续播放）
 *    - UIFileSharingEnabled = true（在 iPhone「文件 App → 我的 iPhone → HexRiff」与 Finder 共享目录）
 *    - LSSupportsOpeningDocumentsInPlace = true（支持原地打开曲库文件）
 *    - ITSAppUsesNonExemptEncryption = false（简化 TestFlight / App Store 审核）
 *    - CFBundleDisplayName = HexRiff
 */

import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const projectRoot = process.cwd();
const appleGenDir = path.join(projectRoot, 'src-tauri', 'gen', 'apple');

function findIosInfoPlists(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.name === 'DerivedData' || entry.name === 'Build' || entry.name === '.git') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findIosInfoPlists(fullPath, results);
    } else if (entry.isFile() && entry.name === 'Info.plist') {
      const parentName = path.basename(path.dirname(fullPath));
      if (parentName.endsWith('_iOS') || parentName.toLowerCase().includes('ios')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

function injectOrEnsureKey(xml, keyName, valueXml) {
  const keyTag = `<key>${keyName}</key>`;
  if (xml.includes(keyTag)) {
    return {xml, changed: false};
  }
  const closeIdx = xml.lastIndexOf('</dict>');
  if (closeIdx === -1) {
    throw new Error(`无法在 Info.plist 中定位根 </dict> 标签`);
  }
  const snippet = `\t${keyTag}\n\t${valueXml}\n`;
  return {
    xml: xml.slice(0, closeIdx) + snippet + xml.slice(closeIdx),
    changed: true,
  };
}

function ensureBackgroundAudioMode(xml) {
  const keyRegex = /<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/;
  const match = xml.match(keyRegex);
  if (!match) {
    return injectOrEnsureKey(
      xml,
      'UIBackgroundModes',
      '<array>\n\t\t<string>audio</string>\n\t</array>'
    );
  }
  if (match[1].includes('<string>audio</string>')) {
    return {xml, changed: false};
  }
  const updated = xml.replace(
    keyRegex,
    `<key>UIBackgroundModes</key>\n\t<array>$1\t\t<string>audio</string>\n\t</array>`
  );
  return {xml: updated, changed: true};
}

function patchInfoPlist(plistPath) {
  let xml = fs.readFileSync(plistPath, 'utf8');
  const applied = [];

  const bg = ensureBackgroundAudioMode(xml);
  xml = bg.xml;
  if (bg.changed) applied.push('UIBackgroundModes(audio)');

  const entries = [
    ['UIFileSharingEnabled', '<true/>'],
    ['LSSupportsOpeningDocumentsInPlace', '<true/>'],
    ['ITSAppUsesNonExemptEncryption', '<false/>'],
    ['CFBundleDisplayName', '<string>HexRiff</string>'],
  ];

  for (const [key, val] of entries) {
    const res = injectOrEnsureKey(xml, key, val);
    xml = res.xml;
    if (res.changed) applied.push(key);
  }

  if (applied.length > 0) {
    fs.writeFileSync(plistPath, xml, 'utf8');
    console.log(`✅ 已更新 ${path.relative(projectRoot, plistPath)}：注入 ${applied.join(', ')}`);
  } else {
    console.log(`✅ ${path.relative(projectRoot, plistPath)} 已包含全部 HexRiff iOS 必需权限，无需重复修改。`);
  }
}

function main() {
  console.log('🎸 HexRiff iOS 原生工程初始化开始...\n');

  if (!fs.existsSync(appleGenDir)) {
    console.log('📦 正在调用 Tauri v2 生成 Xcode iOS 工程（src-tauri/gen/apple）...');
    const init = spawnSync('npx', ['@tauri-apps/cli@^2', 'ios', 'init'], {
      cwd: projectRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    if (init.status !== 0) {
      console.error('\n❌ `tauri ios init` 执行失败，请检查以下前置环境（仅需配置一次）：');
      console.error('  1. 请在 macOS 上安装完整版 Xcode（App Store），并执行：');
      console.error('     sudo xcode-select -s /Applications/Xcode.app/Contents/Developer');
      console.error('  2. 添加 Rust iOS 编译目标：');
      console.error('     rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios');
      console.error('  3. 详细排查请参阅 doc/ios-native-app.md');
      process.exit(init.status ?? 1);
    }
  } else {
    console.log('📁 已检测到 src-tauri/gen/apple，跳过重复初始化，直接校验 Info.plist 权限...');
  }

  const plists = findIosInfoPlists(appleGenDir);
  if (plists.length === 0) {
    console.warn('⚠️ 未在 src-tauri/gen/apple 下找到 *_iOS/Info.plist，请手动确认 Xcode 工程路径。');
    process.exit(1);
  }

  for (const plistPath of plists) {
    patchInfoPlist(plistPath);
  }

  console.log('\n🎉 HexRiff iOS 原生工程已就绪！接下来你可以：');
  console.log('  • 模拟器 / 真机热重载调试：npm run tauri:ios:dev');
  console.log('  • 打包 iOS .ipa 安装包：   npm run tauri:ios:build');
  console.log('  • 打开 Xcode 配置签名团队：open src-tauri/gen/apple/*.xcodeproj');
  console.log('\n💡 提示：安装到 iPhone 后，把音乐文件夹放入「文件 App → 我的 iPhone → HexRiff」，');
  console.log('   在 App 内点击「扫描 HexRiff 曲库目录」即可免重复授权离线播放。\n');
}

main();
