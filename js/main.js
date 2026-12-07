import { SITE_CONFIG } from './config/siteConfig.js';
import { eventBus } from './core/eventBus.js';
import { ModuleRegistry } from './core/registry.js';
import { Router } from './core/router.js';
import { Navbar } from './core/navbar.js';
import { settingsStore } from './services/settingsStore.js';
import { initOpenCC } from './utils/zhConverter.js';

// 功能模組匯入（依功能模組資料夾拆分）
import { homeModule } from '../modules/home/index.js';
import { songsModule } from '../modules/songs/index.js';
import { ratingModule } from '../modules/rating/index.js';
import { dataTransferModule } from '../modules/data-transfer/index.js';

// 空白預留擴充分頁（預設 status: 'reserved', showInNav: false，不會顯示於導覽列）
import { slot1Module } from '../modules/slot-1/index.js';
import { slot2Module } from '../modules/slot-2/index.js';
import { slot3Module } from '../modules/slot-3/index.js';

function bootstrap() {
  const headerEl = document.getElementById('app-header');
  const mainEl = document.getElementById('app-main');
  const footerTextEl = document.getElementById('app-footer-text');

  if (!headerEl || !mainEl) {
    throw new Error('找不到必要的頁面掛載點（#app-header 或 #app-main）');
  }

  // 套用頁尾佔位文字（來源：js/config/siteConfig.js）
  if (footerTextEl) {
    footerTextEl.textContent = SITE_CONFIG.footerText;
  }

  // 1. 初始化模組註冊表並註冊所有模組
  const registry = new ModuleRegistry(eventBus);

  // [擴充點] 新增功能模組時，在此清單加入匯入的模組即可自動串接路由、導覽列與首頁
  registry.registerMany([
    homeModule,
    songsModule,
    ratingModule,
    dataTransferModule,
    slot1Module,
    slot2Module,
    slot3Module,
  ]);

  // 2. 初始化頂部動態導覽列
  const navbar = new Navbar({
    container: headerEl,
    registry,
    eventBus,
    siteConfig: SITE_CONFIG,
  });
  navbar.init();

  // 3. 初始化 Hash 路由器並掛載當前頁面
  const router = new Router({
    registry,
    eventBus,
    outlet: mainEl,
    siteConfig: SITE_CONFIG,
  });
  router.start();

  // 4. 非同步依 IP 判斷預設區域（僅日本 IP 自動設為 jp，其餘或離線維持 intl，不覆蓋手動設定）
  settingsStore.detectInitialRegionByIp();

  // 5. 背景非同步預載 opencc-js（簡轉繁完整詞庫，離線時自動降級使用內建字表）
  initOpenCC();
}

document.addEventListener('DOMContentLoaded', bootstrap);
