// lang.js — тексты игры на туркменском и русском. Выбор сохраняется в localStorage.
// Здесь нельзя обращаться к CONFIG на верхнем уровне — она объявлена в game.js.
const Lang = (() => {
  const KEY = 'tamdyr.lang';
  const TEXTS = {
    tk: {
      start: 'Başla',
      record: 'Rekord',
      recordValue: n => 'Rekord: ' + n,
      back: 'yza gaýtmak üçin basyň',
      soundOn: 'Ses: açyk',
      soundOff: 'Ses: öçük',
      musicOn: 'Saz: açyk',
      musicOff: 'Saz: öçük',
      lang: 'Dil: Türkmençe',
      resume: 'Dowam et',
      restart: 'Täzeden',
      menu: 'Menýu',
      subtitle: 'Tamdyrda çörek bişir',
      pause: 'Arakesme',
      gameOver: 'Oýun gutardy',
      score: 'Bal',
      streak: 'Seriýa',
      newRecord: 'Täze rekord!',
      order: 'Sargyt',
      dough: 'Hamyr',
      hint: 'Hamyra ýa-da tamdyra basyň — çöregi ýelmäň. Sary çarçuwa — taýýar, almak üçin basyň.',
      notReady: s => 'Entek bişmedi · ýene ' + s + ' s',
      raw: 'Çig çörek',
      burnt: 'Ýandy!',
      orderLost: 'Sargyt ýitdi!',
      full: 'Tamdyr doly'
    },
    ru: {
      start: 'Начать',
      record: 'Рекорд',
      recordValue: n => 'Рекорд: ' + n,
      back: 'тап — назад',
      soundOn: 'Звук: вкл',
      soundOff: 'Звук: выкл',
      musicOn: 'Музыка: вкл',
      musicOff: 'Музыка: выкл',
      lang: 'Язык: Русский',
      resume: 'Продолжить',
      restart: 'Заново',
      menu: 'Меню',
      subtitle: 'Пекарь чурека в тамдыре',
      pause: 'Пауза',
      gameOver: 'Игра окончена',
      score: 'Очки',
      streak: 'Серия',
      newRecord: 'Новый рекорд!',
      order: 'Заказ',
      dough: 'Тесто',
      hint: 'Тапни по тесту или по тамдыру — прилепить. Жёлтая рамка — готово, тапни, чтобы снять.',
      notReady: s => 'Ещё печётся · ' + s + ' с',
      raw: 'Сырой',
      burnt: 'Сгорел!',
      orderLost: 'Заказ пропал!',
      full: 'Тамдыр полон'
    }
  };

  let cur = 'tk';

  function load() {
    try {
      const v = localStorage.getItem(KEY);
      if (v && TEXTS[v]) cur = v;
    } catch (e) { /* без хранилища — туркменский */ }
  }

  function toggle() {
    cur = cur === 'tk' ? 'ru' : 'tk';
    try { localStorage.setItem(KEY, cur); } catch (e) { /* не сохранится — не страшно */ }
    return cur;
  }

  // t('score') → строка; t('notReady', 5) → строка с числом
  function t(key, ...args) {
    const v = TEXTS[cur][key];
    return typeof v === 'function' ? v(...args) : v;
  }

  return { load, toggle, t, current: () => cur };
})();
