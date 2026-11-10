(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QUIET_TOPICS = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const topics = [
    ['全部', '精选推荐', 'nature landscape'],
    ['山野', '山野', 'mountain landscape'],
    ['海岸', '海岸', 'ocean coast'],
    ['森林', '森林', 'forest woodland'],
    ['湖畔', '湖畔', 'calm lake'],
    ['雪景', '雪景', 'snow landscape'],
    ['星空', '星空', 'starry night sky'],
    ['花野', '花野', 'wildflower meadow'],
    ['旷野', '旷野', 'grassland plain'],
    ['晨雾', '晨雾', 'foggy morning landscape'],
    ['极简', '极简', 'minimalist landscape']
  ];
  const pool = [
    ['晨雾森林', 'misty forest morning'],
    ['湖上薄雾', 'misty lake sunrise'],
    ['雪后山脊', 'snow mountain ridge'],
    ['海岸暮色', 'quiet coastal dusk'],
    ['沙漠月色', 'desert moonlight'],
    ['竹林细雨', 'bamboo forest rain'],
    ['高山云海', 'mountains above clouds'],
    ['秋日林间', 'autumn forest path'],
    ['星空旷野', 'starry grassland'],
    ['冰川湖泊', 'glacial lake'],
    ['樱花小路', 'cherry blossom path'],
    ['麦田黄昏', 'wheat field sunset'],
    ['悬崖海岸', 'ocean cliff'],
    ['枫叶山谷', 'maple valley'],
    ['晨露草原', 'dewy meadow sunrise'],
    ['瀑布深谷', 'waterfall valley'],
    ['沙丘曲线', 'sand dunes'],
    ['极光雪原', 'aurora over snow'],
    ['荷塘', 'lotus pond'],
    ['松林阳光', 'pine forest sunlight'],
    ['河岸晨光', 'riverbank morning'],
    ['火山云雾', 'volcano mist landscape'],
    ['薰衣草田', 'lavender field'],
    ['冰湖倒影', 'frozen lake reflection'],
    ['安静海岸', 'empty tropical beach'],
    ['峡谷光影', 'canyon light'],
    ['茶山云雾', 'tea mountain mist'],
    ['银杏秋色', 'ginkgo autumn'],
    ['海边灯塔', 'lighthouse coast'],
    ['雪山倒影', 'snow mountain lake reflection'],
    ['荒野之路', 'empty landscape road'],
    ['苔原云影', 'tundra clouds'],
    ['棕榈海岸', 'palm coastline'],
    ['梯田云雾', 'rice terrace mist'],
    ['红树林', 'mangrove calm water'],
    ['月光海面', 'moonlit ocean']
  ];
  const queries = Object.fromEntries(topics.map(([id, , query]) => [id, query]));
  function view() {
    return [...topics.map(([id, label]) => ({id, label})), {id: '盲盒', label: '盲盒'}];
  }
  function dayIndex(date) {
    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();
    return Math.floor(Date.UTC(y, m, d) / 86400000);
  }
  function blindFor(date) {
    const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const index = ((dayIndex(when) % pool.length) + pool.length) % pool.length;
    const [name, query] = pool[index];
    const month = String(when.getMonth() + 1).padStart(2, '0');
    const day = String(when.getDate()).padStart(2, '0');
    return {name, query, day: `${when.getFullYear()}-${month}-${day}`};
  }
  return {topics, pool, queries, view, blindFor};
});
