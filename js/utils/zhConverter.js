import { eventBus } from '../core/eventBus.js';

/**
 * 純前端簡繁轉換與搜尋正規化模組（方向 C：混合架構）
 * - 顯示層 toTraditionalChinese(text)：
 *   優先使用背景載入之 opencc-js (cn -> tw)，尚未載入或離線時即時使用內建常用簡繁字表，
 *   並疊加台灣 maimai 音遊專用詞彙修正。
 * - 搜尋層 normalizeForSearch(text)：
 *   同步執行 NFKC 全形轉半形、小寫化、簡繁統一、常見日文新字體轉繁體對齊，
 *   讓打繁體可搜到簡體與日文原曲漢字，打簡體亦可搜到繁體。
 */

const OPENCC_CDNS = [
  'https://cdn.jsdelivr.net/npm/opencc-js@1.0.5/dist/umd/full.js',
  'https://unpkg.com/opencc-js@1.0.5/dist/umd/full.js',
];

// 音遊與台灣慣用詞彙修正（同時涵蓋轉換前簡體與轉換後常見異體）
const MAIMAI_PHRASE_FIXES = Object.freeze([
  ['潘多拉', '潘朵拉'],
  ['一筆畫', '一筆劃'],
  ['一笔画', '一筆劃'],
  ['体力谱', '體力譜'],
  ['技术谱', '技術譜'],
  ['综合力', '綜合力'],
  ['定数诈欺', '定數詐欺'],
  ['定数', '定數'],
  ['诈欺', '詐欺'],
  ['纵连', '縱連'],
  ['双押', '雙押'],
  ['长押', '長押'],
  ['单手', '單手'],
  ['绝赞', '絕讚'],
  ['扫键', '掃鍵'],
  ['叠键', '疊鍵'],
  ['发狂', '發狂'],
  ['旋转', '旋轉'],
  ['转圈', '轉圈'],
  ['变速', '變速'],
  ['节奏', '節奏'],
  ['红谱', '紅譜'],
  ['紫谱', '紫譜'],
  ['白谱', '白譜'],
  ['绿谱', '綠譜'],
  ['黄谱', '黃譜'],
  ['谱面', '譜面'],
  ['宴会场', '宴會場'],
  ['千本樱', '千本櫻'],
  ['网络', '網路'],
  ['软件', '軟體'],
  ['键盘', '鍵盤'],
  ['触控', '觸控'],
]);

// 內建高頻簡體 → 繁體對照字表（以明確成對格式儲存，絕不偏移，零延遲即時轉換＋完全離線備援）
const CHAR_S2T_ENTRIES =
  '万萬 与與 专專 业業 丛叢 东東 丝絲 丢丟 两兩 严嚴 丧喪 个個 临臨 丽麗 举舉 义義 乌烏 乐樂 习習 乡鄉 书書 买買 乱亂 争爭 于於 亏虧 云雲 亚亞 产產 亲親 亿億 仅僅 从從 仪儀 们們 价價 众眾 优優 会會 伟偉 传傳 伤傷 伦倫 伪偽 体體 余餘 侠俠 侦偵 侧側 倾傾 偿償 储儲 儿兒 兑兌 党黨 兰蘭 关關 兴興 养養 兽獸 内內 册冊 写寫 军軍 农農 冲沖 决決 况況 冻凍 净淨 准準 凉涼 减減 凑湊 几幾 凤鳳 凭憑 凯凱 击擊 划劃 刘劉 则則 刚剛 创創 删刪 别別 制製 刹剎 剂劑 剑劍 剧劇 劝勸 办辦 务務 动動 励勵 劲勁 劳勞 势勢 勋勳 区區 医醫 华華 协協 单單 卖賣 卫衛 历歷 厉厲 压壓 厌厭 厕廁 厨廚 县縣 参參 双雙 发發 变變 叙敘 叶葉 号號 叹歎 听聽 启啟 吓嚇 吗嗎 员員 呜嗚 响響 哑啞 哗嘩 唤喚 喷噴 园園 团團 围圍 国國 图圖 圆圓 圣聖 场場 坏壞 块塊 坚堅 坛壇 坝壩 坠墜 垒壘 垫墊 堕墮 涂塗 增增 声聲 壳殼 处處 备備 复複 够夠 头頭 夸誇 夹夾 夺奪 奋奮 奖獎 奥奧 妇婦 妈媽 娱娛 孙孫 学學 宁寧 宝寶 实實 宠寵 审審 宫宮 宪憲 宽寬 宾賓 寝寢 对對 寻尋 导導 寿壽 将將 尔爾 尘塵 尝嘗 尽盡 层層 属屬 屡屢 岁歲 岂豈 岗崗 岛島 岭嶺 峡峽 币幣 帅帥 师師 帐帳 帘簾 带帶 帮幫 广廣 庄莊 庆慶 库庫 应應 庙廟 庞龐 废廢 开開 异異 弃棄 张張 弥彌 弯彎 弹彈 强強 归歸 当當 录錄 彻徹 径徑 忆憶 忧憂 态態 怎怎 总總 恋戀 恒恆 恶惡 恼惱 悦悅 悬懸 惧懼 惨慘 惩懲 惯慣 愤憤 愧愧 愿願 慑懾 怜憐 怀懷 战戰 户戶 扑撲 执執 扩擴 扫掃 扬揚 扰擾 抚撫 抛拋 抢搶 护護 报報 拟擬 拥擁 拦攔 拧擰 拨撥 择擇 损損 捡撿 换換 捣搗 据據 挂掛 採採 挡擋 挣掙 挤擠 挥揮 搅攪 携攜 摄攝 摆擺 摇搖 摊攤 撑撐 敌敵 敛斂 数數 斩斬 断斷 无無 旧舊 时時 显顯 晒曬 晓曉 晕暈 暂暫 术術 机機 杀殺 杂雜 权權 条條 来來 杨楊 杰傑 极極 构構 枢樞 枪槍 枫楓 柜櫃 柠檸 标標 栋棟 栏欄 树樹 栖棲 样樣 档檔 桥橋 梦夢 检檢 棱稜 楼樓 概概 樱櫻 欢歡 欧歐 歼殲 残殘 毁毀 毕畢 气氣 氢氫 汉漢 汤湯 沟溝 没沒 沦淪 沧滄 泪淚 泻瀉 泼潑 泽澤 洁潔 洒灑 浅淺 浆漿 浇澆 浊濁 测測 济濟 浏瀏 浑渾 浓濃 涌湧 涛濤 涨漲 涩澀 润潤 渐漸 温溫 湾灣 湿濕 溃潰 滚滾 满滿 滤濾 滥濫 滨濱 滩灘 潜潛 灭滅 灯燈 灵靈 灾災 灿燦 炉爐 炼煉 炽熾 烂爛 烦煩 烧燒 热熱 爱愛 爷爺 牵牽 牺犧 状狀 犹猶 独獨 狮獅 狱獄 猪豬 猫貓 献獻 环環 现現 琐瑣 瑶瑤 产產 电電 画畫 畅暢 疗療 疯瘋 痴痴 痪瘓 皱皺 监監 盖蓋 盗盜 盘盤 睁睜 矿礦 码碼 砖磚 确確 礼禮 祸禍 离離 积積 称稱 税稅 稳穩 穷窮 窃竊 窝窩 竞競 笔筆 笼籠 筑築 筛篩 简簡 篮籃 筹籌 签簽 类類 粮糧 紧緊 纠糾 红紅 纤纖 约約 级級 纪紀 纯純 纲綱 纳納 纵縱 纷紛 纸紙 纹紋 纺紡 纽紐 线線 练練 组組 绅紳 细細 织織 终終 绊絆 绍紹 经經 绑綁 结結 绕繞 绘繪 给給 绚絢 绝絕 绞絞 统統 继繼 绩績 绪緒 续續 绮綺 绯緋 维維 绵綿 绷繃 绸綢 综綜 绽綻 绿綠 缓緩 缅緬 缆纜 缎緞 编編 缘緣 缝縫 缩縮 缠纏 缴繳 网網 罗羅 罚罰 罢罷 翘翹 耸聳 耻恥 聊聊 职職 联聯 聪聰 肃肅 肠腸 肤膚 肾腎 肿腫 胀脹 胁脅 胆膽 胜勝 胶膠 脉脈 脏臟 脑腦 脚腳 脱脫 脸臉 腊臘 腾騰 舰艦 舱艙 艳艷 艺藝 节節 芦蘆 苍蒼 苏蘇 苹蘋 范範 荣榮 药藥 莱萊 莲蓮 获獲 萝蘿 营營 萧蕭 萨薩 葱蔥 蒋蔣 蓝藍 蔑蔑 藏藏 虑慮 虚虛 虫蟲 虾蝦 虽雖 蚂螞 蚕蠶 蛮蠻 蜡蠟 补補 衬襯 装裝 袭襲 裤褲 见見 观觀 规規 视視 览覽 觉覺 触觸 计計 订訂 认認 讨討 让讓 训訓 议議 讯訊 记記 讲講 讳諱 讶訝 许許 论論 讼訟 讽諷 设設 访訪 诀訣 证證 评評 识識 诉訴 词詞 译譯 试試 诗詩 诚誠 话話 诞誕 询詢 该該 详詳 语語 误誤 说說 请請 诸諸 诺諾 读讀 课課 谁誰 调調 谅諒 谈談 谊誼 谋謀 谍諜 谐諧 谓謂 谜謎 谢謝 谣謠 谨謹 谦謙 谱譜 贝貝 贞貞 负負 贡貢 财財 责責 贤賢 败敗 账賬 货貨 质質 贩販 贪貪 贫貧 贬貶 购購 贯貫 贱賤 贴貼 贵貴 贷貸 贸貿 费費 贺賀 贼賊 贾賈 资資 赋賦 赌賭 赏賞 赐賜 赔賠 赖賴 赚賺 赛賽 赞贊 赠贈 赢贏 赵趙 赶趕 趋趨 跃躍 踪蹤 车車 轧軋 轨軌 轩軒 转轉 轮輪 软軟 轰轟 轻輕 载載 较較 辅輔 辆輛 辈輩 辉輝 辑輯 输輸 辞辭 辩辯 边邊 辽遼 达達 迁遷 过過 迈邁 运運 还還 这這 进進 远遠 违違 连連 迟遲 适適 选選 逊遜 递遞 逻邏 遗遺 遥遙 邮郵 邻鄰 郁鬱 释釋 里裡 鉴鑒 针針 钉釘 钙鈣 钝鈍 钞鈔 钟鍾 钢鋼 钠鈉 钥鑰 钦欽 钩鉤 钮鈕 钱錢 钳鉗 钻鑽 铁鐵 铃鈴 铅鉛 铜銅 铝鋁 铭銘 银銀 销銷 锁鎖 锅鍋 锋鋒 错錯 锡錫 锦錦 键鍵 锯鋸 镇鎮 镜鏡 长長 门門 闪閃 闭閉 问問 闯闖 闲閒 间間 闷悶 闹鬧 闻聞 阀閥 阁閣 阅閱 阐闡 阔闊 队隊 阳陽 阴陰 阵陣 阶階 际際 陆陸 陈陳 险險 随隨 隐隱 难難 雾霧 静靜 韦韋 韩韓 韵韻 页頁 顶頂 项項 顺順 须須 顽頑 顾顧 顿頓 颁頒 颂頌 预預 领領 颇頗 颈頸 频頻 颗顆 题題 额額 颜顏 风風 飘飄 飞飛 饥饑 饭飯 饮飲 饰飾 饱飽 饲飼 饶饒 饺餃 饼餅 饿餓 馆館 马馬 驱驅 驳駁 驴驢 驶駛 驻駐 驼駝 驾駕 骂罵 骄驕 骆駱 验驗 骏駿 骑騎 骗騙 骚騷 骤驟 鱼魚 鲁魯 鲜鮮 鲸鯨 鸟鳥 鸡雞 鸣鳴 鸭鴨 鸿鴻 鹅鵝 鹏鵬 鹤鶴 鹰鷹 麦麥 黄黃 齐齊 齿齒 龄齡 龙龍 龟龜 叠疊 诈詐 压壓 场場 谱譜 绝絕 赞讚 纵縱 连連 双雙 扫掃 键鍵 触觸 控控 圣聖 剑劍';

const CHAR_S2T_MAP = new Map();
for (const pair of CHAR_S2T_ENTRIES.split(/\s+/)) {
  if (pair.length === 2 && pair[0] !== pair[1] && !CHAR_S2T_MAP.has(pair[0])) {
    CHAR_S2T_MAP.set(pair[0], pair[1]);
  }
}

// 常見日文新字體 → 繁體漢字對齊表（僅供搜尋正規化使用，不改動原始日文曲名顯示）
const JP_SHINJITAI_TO_TRAD = Object.freeze({
  桜: '櫻',
  焔: '焰',
  黒: '黑',
  剣: '劍',
  国: '國',
  竜: '龍',
  楽: '樂',
  悪: '惡',
  戦: '戰',
  変: '變',
  鉄: '鐵',
  恋: '戀',
  声: '聲',
  昼: '晝',
  涙: '淚',
  壊: '壞',
  伝: '傳',
  転: '轉',
  団: '團',
  図: '圖',
  広: '廣',
  応: '應',
  気: '氣',
  覚: '覺',
  観: '觀',
  辺: '邊',
  駅: '驛',
  実: '實',
  宝: '寶',
  対: '對',
  専: '專',
  将: '將',
  残: '殘',
  浄: '淨',
  満: '滿',
  済: '濟',
  滝: '瀧',
  沢: '澤',
  浜: '濱',
  湾: '灣',
  焼: '燒',
  砕: '碎',
  礼: '禮',
  絵: '繪',
  続: '續',
  総: '總',
  緑: '綠',
  縦: '縱',
  繊: '纖',
  聴: '聽',
  臓: '臟',
  蛍: '螢',
  装: '裝',
  訳: '譯',
  読: '讀',
  豊: '豐',
  賛: '讚',
  軽: '輕',
  辞: '辭',
  遅: '遲',
  銭: '錢',
  錬: '鍊',
  闘: '鬥',
  隠: '隱',
  雑: '雜',
  霊: '靈',
  静: '靜',
  駆: '驅',
  騒: '騷',
  験: '驗',
  髪: '髮',
  撃: '擊',
  暁: '曉',
  酔: '醉',
  躯: '軀',
  堕: '墮',
  獣: '獸',
  仮: '假',
  価: '價',
  偽: '偽',
  児: '兒',
  両: '兩',
  円: '圓',
  写: '寫',
  処: '處',
  剤: '劑',
  効: '效',
  励: '勵',
  労: '勞',
  勧: '勸',
  巻: '卷',
  双: '雙',
  収: '收',
  号: '號',
  圧: '壓',
  塩: '鹽',
  増: '增',
  売: '賣',
  奥: '奧',
  奨: '獎',
  学: '學',
  属: '屬',
  峡: '峽',
  帯: '帶',
  帰: '歸',
  庁: '廳',
  廃: '廢',
  弾: '彈',
  当: '當',
  径: '徑',
  従: '從',
  徳: '德',
  懐: '懷',
  戯: '戲',
  払: '拂',
  抜: '拔',
  択: '擇',
  拝: '拜',
  拠: '據',
  拡: '擴',
  挙: '舉',
  挟: '挾',
  捜: '搜',
  揺: '搖',
  摂: '攝',
  数: '數',
  斉: '齊',
  断: '斷',
  旧: '舊',
  暦: '曆',
  会: '會',
  栄: '榮',
  検: '檢',
  様: '樣',
  権: '權',
  横: '橫',
  歓: '歡',
  歩: '步',
  歯: '齒',
  歴: '歷',
  浅: '淺',
  渇: '渴',
  渓: '溪',
  滞: '滯',
  潜: '潛',
  瀬: '瀨',
  点: '點',
  営: '營',
  争: '爭',
  独: '獨',
  猟: '獵',
  献: '獻',
  画: '畫',
  畳: '疊',
  発: '發',
  盗: '盜',
  尽: '盡',
  称: '稱',
  稲: '稻',
  穂: '穗',
  穏: '穩',
  粋: '粹',
  糸: '絲',
  経: '經',
  継: '繼',
  縁: '緣',
  縄: '繩',
  缶: '罐',
  粛: '肅',
  脳: '腦',
  舗: '舖',
  芸: '藝',
  荘: '莊',
  万: '萬',
  蔵: '藏',
  薬: '藥',
  虫: '蟲',
  蛮: '蠻',
  覧: '覽',
  触: '觸',
  証: '證',
  譲: '讓',
  遥: '遙',
  醸: '釀',
  釈: '釋',
  鉱: '礦',
  鋭: '銳',
  鋳: '鑄',
  録: '錄',
  関: '關',
  陥: '陷',
  険: '險',
  随: '隨',
  難: '難',
  頼: '賴',
  顕: '顯',
  類: '類',
  黙: '默',
});

let openccConverter = null;
let openccLoadStarted = false;

/** @type {Map<string, string>} */
const displayMemo = new Map();
/** @type {Map<string, string>} */
const searchMemo = new Map();
const MAX_MEMO_SIZE = 8000;

function setMemo(map, key, val) {
  if (map.size >= MAX_MEMO_SIZE) map.clear();
  map.set(key, val);
  return val;
}

function applyPhraseFixes(text) {
  let out = text;
  for (const [from, to] of MAIMAI_PHRASE_FIXES) {
    if (out.includes(from)) {
      out = out.split(from).join(to);
    }
  }
  return out;
}

function fallbackS2T(text) {
  let out = '';
  for (const ch of text) {
    out += CHAR_S2T_MAP.get(ch) || ch;
  }
  return out;
}

/**
 * 將簡體中文字串轉為台灣繁體中文（用於別名與譜面標籤顯示）
 * 優先使用已載入的 opencc-js (cn -> tw)，否則即時使用內建字表＋音遊詞彙表。
 */
export function toTraditionalChinese(text) {
  const input = String(text ?? '');
  if (!input) return '';

  const cached = displayMemo.get(input);
  if (cached !== undefined) return cached;

  let converted = applyPhraseFixes(input);
  if (openccConverter) {
    try {
      converted = openccConverter(converted);
    } catch {
      converted = fallbackS2T(converted);
    }
  } else {
    converted = fallbackS2T(converted);
  }
  converted = applyPhraseFixes(converted);

  return setMemo(displayMemo, input, converted);
}

/**
 * 將文字正規化為統一搜尋鍵（支援繁簡雙向互通、日文新字體互通、全形轉半形與忽略大小寫）
 * 適用於：曲名、曲師、譜師、歌曲別名、譜面標籤與使用者輸入關鍵字。
 */
export function normalizeForSearch(text) {
  const input = String(text ?? '');
  if (!input) return '';

  const cached = searchMemo.get(input);
  if (cached !== undefined) return cached;

  // 1. NFKC 處理全形轉半形與相容字元，並轉小寫
  const nfkc = input.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  // 2. 簡繁統一轉為繁體
  const trad = toTraditionalChinese(nfkc);
  // 3. 日文新字體對齊繁體漢字（如 桜→櫻、焔→焰、黒→黑）
  let out = '';
  for (const ch of trad) {
    out += JP_SHINJITAI_TO_TRAD[ch] || ch;
  }

  return setMemo(searchMemo, input, out);
}

function injectScript(src) {
  return new Promise((resolve, reject) => {
    if (window.OpenCC && typeof window.OpenCC.Converter === 'function') {
      resolve(window.OpenCC);
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.openccJs = src;
    script.onload = () => {
      if (window.OpenCC && typeof window.OpenCC.Converter === 'function') {
        resolve(window.OpenCC);
      } else {
        reject(new Error('OpenCC 已載入但未暴露 window.OpenCC'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`無法載入 OpenCC: ${src}`));
    };
    document.head.appendChild(script);
  });
}

/**
 * 背景非同步載入 opencc-js（cn -> tw）完整字典。
 * 載入成功後會清空轉換快取並發送 'zhconverter:ready' 事件，讓頁面無縫升級為完整詞庫轉換；
 * 離線或 CDN 無法連線時靜默維持內建對照表，完全不影響頁面運作。
 */
export async function initOpenCC() {
  if (openccConverter) return true;
  if (openccLoadStarted || typeof document === 'undefined') return false;
  openccLoadStarted = true;

  for (const src of OPENCC_CDNS) {
    try {
      const OpenCC = await injectScript(src);
      openccConverter = OpenCC.Converter({ from: 'cn', to: 'tw' });
      displayMemo.clear();
      searchMemo.clear();
      eventBus.emit('zhconverter:ready', { provider: 'opencc-js' });
      return true;
    } catch {
      // 嘗試下一個 CDN 或降級為內建字表
    }
  }
  return false;
}

export function isOpenCCReady() {
  return Boolean(openccConverter);
}
