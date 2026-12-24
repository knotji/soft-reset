const SIGNS =
  /อยากตาย|ไม่อยาก(มีชีวิต|อยู่(ต่อ|แล้ว|อีก|บนโลก|$)|ตื่น(ขึ้น)?มาอีก|หายใจ)|ไม่ต้องตื่น(ขึ้น)?มาอีก|ฆ่าตัว|ปลิดชีวิต|จบชีวิต|ทำร้ายตัวเอง|กรีด(แขน|ข้อมือ|ตัวเอง)|ผูกคอ|กินยาตาย|อยากหายไป(เลย|ตลอด|$)|หายไปจากโลก|ตายๆไป|ตายไป(ซะ|ให้พ้น)|(โดน|ถูก)(เขา|แฟน|สามี|พ่อ|แม่)?(ทำร้าย|ตบตี|ซ้อม|ข่มขืน)/;
const SIGNS_IN_ENGLISH = /suicid|kill (myself|me)|self.?harm|want to die|end my life/i;

/** True when the words need a person, not a card. Checked before anything is sent to the AI. */
export const needsPerson = (text: string) =>
  // Thai has no fixed spacing, so look at each phrase and at the whole with the spaces taken out.
  [...text.split(/\s+/), text.replace(/\s+/g, "")].some((part) => SIGNS.test(part)) || SIGNS_IN_ENGLISH.test(text);
