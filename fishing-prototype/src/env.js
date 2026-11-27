// 真实时间与天气：省会列表、取天气、时段划分，以及它们对钓鱼的影响。
// 原型阶段由网页直接向免费天气接口（Open-Meteo）取数；正式版改成服务器每小时取一次并缓存。

// [省份, 省会, 纬度, 经度]
export const CAPITALS = [
  ['北京', '北京', 39.9, 116.41], ['天津', '天津', 39.13, 117.2], ['河北', '石家庄', 38.04, 114.51], ['山西', '太原', 37.87, 112.55],
  ['内蒙古', '呼和浩特', 40.84, 111.75], ['辽宁', '沈阳', 41.8, 123.43], ['吉林', '长春', 43.88, 125.32], ['黑龙江', '哈尔滨', 45.8, 126.53],
  ['上海', '上海', 31.23, 121.47], ['江苏', '南京', 32.06, 118.8], ['浙江', '杭州', 30.27, 120.15], ['安徽', '合肥', 31.82, 117.23],
  ['福建', '福州', 26.07, 119.3], ['江西', '南昌', 28.68, 115.86], ['山东', '济南', 36.65, 117.12], ['河南', '郑州', 34.75, 113.63],
  ['湖北', '武汉', 30.59, 114.31], ['湖南', '长沙', 28.23, 112.94], ['广东', '广州', 23.13, 113.26], ['广西', '南宁', 22.82, 108.37],
  ['海南', '海口', 20.04, 110.2], ['重庆', '重庆', 29.56, 106.55], ['四川', '成都', 30.57, 104.07], ['贵州', '贵阳', 26.65, 106.63],
  ['云南', '昆明', 25.04, 102.71], ['西藏', '拉萨', 29.65, 91.14], ['陕西', '西安', 34.34, 108.94], ['甘肃', '兰州', 36.06, 103.83],
  ['青海', '西宁', 36.62, 101.78], ['宁夏', '银川', 38.49, 106.23], ['新疆', '乌鲁木齐', 43.83, 87.62],
  ['香港', '香港', 22.32, 114.17], ['澳门', '澳门', 22.2, 113.55], ['台湾', '台北', 25.03, 121.57],
];

export const WEATHER_NAME = { sunny: '晴', cloudy: '多云', fog: '雾', rain: '雨', storm: '雷雨', snow: '雪' };
export const BAND_NAME = { dawn: '清晨', day: '白天', dusk: '傍晚', night: '夜晚' };

// 气象代码（WMO）归成六种天气
export function weatherFromCode(code) {
  if (code === 0 || code === 1) return 'sunny';
  if (code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloudy';
}

// 一天分四段，按设备上的本地时间
export function timeBand(hour) {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19.5) return 'dusk';
  return 'night';
}

const CACHE_KEY = 'moyutang_weather_v1';
const CACHE_MS = 30 * 60 * 1000;
// 取某个省会现在的天气；半小时内用缓存；取不到时返回 null（由调用方决定怎么办）
export async function fetchWeather(province) {
  const cap = CAPITALS.find((c) => c[0] === province);
  if (!cap) return null;
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached && cached.province === province && Date.now() - cached.at < CACHE_MS) return cached.data;
  } catch (e) { /* 缓存坏了就重新取 */ }
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${cap[2]}&longitude=${cap[3]}&current=temperature_2m,weather_code`, { signal: ctl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = await res.json();
    const data = { kind: weatherFromCode(j.current.weather_code), temp: Math.round(j.current.temperature_2m) };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ province, at: Date.now(), data })); } catch (e) { /* 忽略 */ }
    return data;
  } catch (e) {
    return null;
  }
}

// 鱼的习性：哪个时段、哪种天气更活跃（倍数乘在出现权重上，0 表示这时候不出）
const HABIT = {
  // 夜行的底栖鱼
  nianyu: { night: 2.5, dusk: 1.5, day: 0.5, rain: 1.5, storm: 1.5 },
  huangsang: { night: 2.2, dusk: 1.4, day: 0.6, rain: 1.5 },
  dakounian: { night: 2.5, day: 0.4 },
  jiangtuan: { night: 1.8, day: 0.7 },
  huangshan: { night: 3, day: 0.4, rain: 1.5 },
  manli: { night: 1, dawn: 0, day: 0, dusk: 0, rain: 1.5 }, // 鳗鲡只在夜里咬钩
  niqiu: { rain: 2, storm: 2 },
  jiayu: { night: 1.6, sunny: 1.3 },
  // 清晨傍晚追食的掠食鱼
  qiaozui: { dawn: 2.5, dusk: 2.5, day: 0.7, night: 0.6 },
  hongwei: { dawn: 2, dusk: 2, night: 0.6 },
  ganyu: { dawn: 1.8, dusk: 1.8, night: 0.5 },
  guiyu: { dawn: 1.6, dusk: 1.8, night: 1.3 },
  heiyu: { sunny: 1.5, day: 1.3, night: 0.6, snow: 0.3 },
  // 白天活跃的小鱼
  baitiao: { day: 1.3, night: 0.3, sunny: 1.3 },
  makou: { day: 1.4, night: 0.3 },
  maisui: { night: 0.5 },
  // 雨天爱开口的
  liyu: { rain: 1.6, cloudy: 1.2 },
  jiyu: { rain: 1.3, cloudy: 1.2, snow: 1.3 }, // 鲫鱼冬天照样咬
  caoyu: { sunny: 1.3, snow: 0.3 },
  bailian: { sunny: 1.3, snow: 0.3 },
  hualian: { sunny: 1.3, snow: 0.3 },
  luofei: { snow: 0, sunny: 1.3 }, // 罗非鱼怕冷
  yinyu: { snow: 1.5 },
};
export function fishFactor(fish, band, weather) {
  const h = HABIT[fish.id];
  if (!h) return 1;
  return (h[band] ?? 1) * (h[weather] ?? 1);
}

// 等口时间的倍数（越小咬得越快）和空等概率的增减
const BITE_BAND = { dawn: 0.75, day: 1, dusk: 0.75, night: 0.95 };
const BITE_WEATHER = { sunny: 1, cloudy: 0.9, fog: 1, rain: 0.8, storm: 1.3, snow: 1.35 };
const NOBITE_WEATHER = { sunny: 0, cloudy: -0.02, fog: 0, rain: -0.04, storm: 0.1, snow: 0.1 };
export const biteFactor = (band, weather) => BITE_BAND[band] * BITE_WEATHER[weather];
export const noBiteDelta = (weather) => NOBITE_WEATHER[weather];

// 给玩家看的一两句鱼情
export function fishReport(band, weather) {
  const t = { dawn: '清晨是窗口期，翘嘴、红尾这类掠食鱼最活跃', day: '白天小鱼多，白条、马口好钓', dusk: '傍晚是窗口期，翘嘴、鳜鱼开始追食', night: '夜里鲶鱼、黄辣丁、黄鳝出来了，鳗鲡只在夜里咬钩' }[band];
  const w = { sunny: '晴天草鱼、鲢鱼爱浮上来', cloudy: '多云天鱼口不错', fog: '起雾了，看浮漂要更仔细', rain: '下雨鱼口好，鲤鱼、鲶鱼、泥鳅更爱咬', storm: '雷雨天鱼口差，空军概率高', snow: '下雪天鱼口慢，只有鲫鱼照常开口' }[weather];
  return [t, w];
}
