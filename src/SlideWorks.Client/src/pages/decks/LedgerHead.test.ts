import { describe, expect, it } from 'vitest';
import { hasLongWord } from './LedgerHead';

describe('hasLongWord', () => {
  it('counts a run of 24 characters with no space or hyphen', () => {
    expect(hasLongWord(null, 'x'.repeat(24))).toBe(true);
    expect(hasLongWord('x'.repeat(23), `${'x'.repeat(23)}-${'x'.repeat(23)}`)).toBe(false);
  });

  it('leaves out scripts written without spaces, which the browser breaks by itself', () => {
    expect(hasLongWord('รายงานความคืบหน้าประจำไตรมาสของทีมวิศวกรรมแพลตฟอร์ม')).toBe(false);
    expect(hasLongWord('平台工程团队季度进度回顾与下一季度的工作计划安排说明会议')).toBe(false);
    expect(hasLongWord('プラットフォームチームの四半期レビューと次の計画について')).toBe(false);
    expect(hasLongWord('ລາຍງານຄວາມຄືບໜ້າປະຈຳໄຕມາດຂອງທີມວິສະວະກຳ')).toBe(false);
    expect(hasLongWord('របាយការណ៍វឌ្ឍនភាពប្រចាំត្រីមាសរបស់ក្រុមវិស្វកម្ម')).toBe(false);
    expect(hasLongWord('အင်ဂျင်နီယာအဖွဲ့၏သုံးလပတ်တိုးတက်မှုအစီရင်ခံစာ')).toBe(false);
  });
});
