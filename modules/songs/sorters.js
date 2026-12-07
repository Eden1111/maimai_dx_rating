/**
 * 曲庫排序策略表（可擴充架構）
 * 後續若需新增其他排序方式（例如 BPM、物量、個人達成率等），
 * 只需透過 registerSongSorter() 註冊新的 { id, label, compare } 物件即可。
 */

const _sorters = [
  {
    id: 'constant-desc',
    label: '定數：由高到低（預設）',
    compare(a, b) {
      if (b.maxConstant !== a.maxConstant) return b.maxConstant - a.maxConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'constant-asc',
    label: '定數：由低到高',
    compare(a, b) {
      if (a.minConstant !== b.minConstant) return a.minConstant - b.minConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'bpm-desc',
    label: 'BPM：由高到低',
    compare(a, b) {
      const bpmA = typeof a.song.bpm === 'number' ? a.song.bpm : -Infinity;
      const bpmB = typeof b.song.bpm === 'number' ? b.song.bpm : -Infinity;
      if (bpmB !== bpmA) return bpmB - bpmA;
      if (b.maxConstant !== a.maxConstant) return b.maxConstant - a.maxConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'bpm-asc',
    label: 'BPM：由低到高',
    compare(a, b) {
      const bpmA = typeof a.song.bpm === 'number' ? a.song.bpm : Infinity;
      const bpmB = typeof b.song.bpm === 'number' ? b.song.bpm : Infinity;
      if (bpmA !== bpmB) return bpmA - bpmB;
      if (b.maxConstant !== a.maxConstant) return b.maxConstant - a.maxConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'version-desc',
    label: '版本：由新到舊',
    compare(a, b) {
      if (b.latestVersionRank !== a.latestVersionRank) {
        return b.latestVersionRank - a.latestVersionRank;
      }
      if (b.maxConstant !== a.maxConstant) return b.maxConstant - a.maxConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'version-asc',
    label: '版本：由舊到新',
    compare(a, b) {
      if (a.latestVersionRank !== b.latestVersionRank) {
        return a.latestVersionRank - b.latestVersionRank;
      }
      if (b.maxConstant !== a.maxConstant) return b.maxConstant - a.maxConstant;
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
  {
    id: 'title-asc',
    label: '曲名：A → Z',
    compare(a, b) {
      return a.song.title.localeCompare(b.song.title, 'ja');
    },
  },
];

export function getSongSorters() {
  return [..._sorters];
}

export function getSongSorterById(id) {
  return _sorters.find((s) => s.id === id) || _sorters[0];
}

export function registerSongSorter(sorter) {
  if (!sorter || !sorter.id || !sorter.label || typeof sorter.compare !== 'function') {
    throw new Error('registerSongSorter: 排序策略必須包含 id、label 與 compare(a, b)');
  }
  const existingIdx = _sorters.findIndex((s) => s.id === sorter.id);
  if (existingIdx >= 0) {
    _sorters[existingIdx] = sorter;
  } else {
    _sorters.push(sorter);
  }
}
