// 篩選按鈕連動（像 Excel 的多重篩選）：按下去會沒有任何結果的按鈕變灰、不能按。
// 防具、武器、飾品、裝備卡、英雄、文片組合頁共用；完全依照資料判斷，不用另外設定哪些等級或類別要關掉。
//
//   buttons   所有篩選按鈕（要有 data-type、data-value）
//   rows      已套用搜尋文字的資料
//   filters   目前選取的條件，例如 { promotion: null, lv: '60' }；可複選的頁面用陣列，例如 { promotion: ['劍客', '武神'] }
//   matches   (row, filters) => 這筆資料符不符合條件
//   groups    共用同一個欄位、只能擇一的條件，例如 [['promotion', 'personality']]
export function updateFilterButtons({ buttons, rows, filters, matches, groups = [] }) {
  buttons.forEach(btn => {
    const { type, value } = btn.dataset;
    // 只看這一顆自己有沒有資料：同一組選的先拿掉，其他組的條件保留
    const multiple = Array.isArray(filters[type]);
    const next = { ...filters };
    (groups.find(group => group.includes(type)) || [type]).forEach(key => { next[key] = multiple ? [] : null; });
    next[type] = multiple ? [value] : value;

    // 已選取的一定要能取消
    const empty = !btn.classList.contains('active')
      && !rows.some(row => matches(row, next));
    btn.disabled = empty;
    btn.title = empty ? '目前的條件下沒有資料' : '';
  });
}
