// People who may hurt someone, written the way visitors name them.
const PARTNER = "(แฟน|สามี|ผัว|เมีย|ภรรยา)(เก่า|ใหม่)?";
const SIBLING = "(พี่|น้อง)(ชาย|สาว)?";
const WHO = `(เขา|${PARTNER}|พ่อเลี้ยง|แม่เลี้ยง|พ่อ|แม่|${SIBLING}|ลุง|ป้า|น้า|อา|ญาติ|ครู|อาจารย์|หัวหน้า|เพื่อน|คนในบ้าน|คนที่บ้าน|คนแปลกหน้า|มีคน)`;
// A place often comes between the person and the action, as in "เพื่อนที่โรงเรียนรุมต่อย".
const WHO_WHERE = `${WHO}((ที่|ใน)(โรงเรียน|ห้อง(เรียน)?|มหาวิทยาลัย|มหาลัย|ที่ทำงาน|ทำงาน|ออฟฟิศ|บ้าน))?`;
const ME = "(เรา|ฉัน|หนู|ผม|กู|เค้า)";
const WHEN = "(ชอบ|มัก|คอย|กำลัง|เพิ่ง|เพิ่งจะ|กำลังจะ|จะ)?(มา)?";
const KICK = "(เตะ|ถีบ)(?!จักรยาน|บอล|ฟุตบอล|ตะกร้อ|มุม|จุดโทษ)";
// "ต่อยอด" is to build on an idea: "ไอเดียถูกต่อยอดไปแล้ว" is good news.
const PUNCH = "ต่อย(?!อด)";
// Practice at a club is not a beating.
const PRACTICE = "(ดนตรี|กีฬา|บอล|ฟุตบอล|เต้น|รบ|ใหญ่|วิ่ง|ร้อง|เพลง|มวย|ทีม|ละคร|พูด|สอบ)";
const HIT = `(ตี|ตบ(?!มือ|มุก|แป้ง)|ซ้อม(?!${PRACTICE})|${KICK}|${PUNCH}|ชก(?!มวย)|ทุบ|กระทืบ|ฟาด|หวด|เฆี่ยน)`;
// The same actions, whether done alone, by a group or with something in hand.
const GROUP = "รุม(กัน)?(มา)?";
const ATTACK = `${WHEN}(เมาแล้ว|ไล่|หยุด)?(${GROUP})?((เอา|ใช้)(ไม้(เรียว|เบสบอล|แขวนเสื้อ)?|เข็มขัด|สายไฟ)(มา)?)?${HIT}`;
// Here the action already names the injury or the part of the body.
const FORCE = `(กระชากผม|บีบคอ(?!ขวด)|ผลัก${ME}?(จน)?(ล้ม|ตกบันได))`;
// หน้า and หลัง can also mean "in front of" and "after" when someone is practising.
const BODY = "(หน้า(?!ที่|จอ|กระจก|ห้อง|บ้าน|ประตู|โรงเรียน|เวที)|หัว(?!ใจ)|ศีรษะ|ท้อง|หลัง(?!เลิก|เรียน|งาน)|แขน|ขา)";

const SIGNS = new RegExp(
  [
    // Wanting to die or to stop living
    "อยาก(จะ)?(ตาย|ฆ่าตัว)|อยากให้ตัวเองตาย|ตาย(ๆ)?(ไป)?(ซะ|เสีย)?(ก็)?(คง)?(จะ)?ดีกว่า|ตาย(ๆ)?ไป(ซะ|เสีย|ให้พ้น|ได้ก็ดี|ก็ดี|เลยก็ดี)",
    "ไม่อยาก(จะ)?(มีชีวิต|หายใจ|อยู่(บน|ใน)โลก|ตื่น(ขึ้น)?(มา)?(อีก|เจอ))",
    // "ไม่อยากอยู่ต่อที่บริษัทนี้" is about a place, not about living.
    "ไม่อยาก(จะ)?อยู่(ต่อ|แล้ว|อีก)+(?!ต่อ|แล้ว|อีก|ที่|ใน|กับ|บ้าน|หอ|ห้อง|ตรง|แถว|บริษัท|โรงเรียน|มหา)|ไม่อยาก(จะ)?อยู่$",
    "ไม่ต้องตื่น(ขึ้น)?(มา)?อีก|(หลับ|นอน)(ไป)?(แล้ว)?ไม่ต้องตื่น|หลับไปตลอด",
    "คิดสั้น|ฆ่าตัว|ฆตต|ปลิด(ชีวิต|ชีพ)",
    "จบชีวิต(ตัวเอง|ตนเอง|ลง|ซะ|เลย|ดีไหม|ดีมั้ย)|(อยาก|คิด(จะ)?|จะ)จบชีวิต(?!โสด|นัก|การ|วัย|มหา|คู่|มัธยม)",
    // Everything, not one thing: "อยากให้งานนี้จบ ๆ ไป" is about the work.
    "อยากให้(ทุกอย่าง|ทุกสิ่ง|ทุกเรื่อง)(มัน)?จบ|อยากจบ(มัน)?(ทุกอย่าง|ทุกสิ่ง)",
    "อยากหายไป(เลย|ตลอด|จาก|$)|หายไปจากโลก",
    "อยู่(ต่อ)?ไป(ทำไม|เพื่ออะไร)|อยู่ไปก็(ไม่มี|ไร้|เป็นภาระ|เท่านั้น)",
    `ไม่มี${ME}(สักคน|ซักคน|อยู่)?(แล้ว)?(ทุกคน|ใครๆ|ใคร|เขา|ที่บ้าน|บ้าน|ครอบครัว|พ่อ|แม่|โลก|ทุกอย่าง)*(ก็)?(คง|น่า)(จะ)?(ดี|สบาย|มีความสุข)`,
    // Ways of doing it
    "ทำร้าย(ร่างกาย)?(ตัวเอง|ตนเอง)|กรีด(แขน|ข้อมือ|ขา|ตัวเอง)|แขวนคอ|ผูกคอ(?!เสื้อ|เชิ้ต)",
    "กินยา(เกินขนาด|ตาย|ฆ่า|นอนหลับ(ทั้ง|หมด)|(ทั้ง|หมด)(ขวด|แผง|กระปุก))",
    "(อยาก|จะ)(กระ)?โดด(ตึก|สะพาน|น้ำ|ลง|ให้รถ)|(กระ)?โดดตึก|อยาก(เดิน|วิ่ง)?(ออกไป)?ให้รถ(ชน|ทับ)",
    // Being hurt by someone. These words alone are enough, however the sentence is built.
    "ข่มขืน|ลวนลาม|ล่วงละเมิด|อนาจาร",
    `ทำร้ายร่างกาย|ขู่(ว่า)?(จะ)?(ฆ่า|ทำร้าย)|(โดน|ถูก)(${WHO_WHERE})?(${GROUP})?(ทำร้าย(?!จิตใจ|ความรู้สึก|น้ำใจ|ใจ)|ทุบตี|ตบตี|กระทืบ)`,
    `(โดน|ถูก)(${WHO_WHERE}${ATTACK}|${GROUP}${HIT}|${ATTACK}${BODY}|ชก(?!มวย)|${PUNCH}|${KICK}|ซ้อม(?!หนัก|${PRACTICE}))`,
    `(โดน|ถูก|${WHO_WHERE})${WHEN}(${GROUP})?${FORCE}`,
    `${WHO_WHERE}${ATTACK}(${BODY}|${ME}(?!เล่น|แพ้|ชนะ|ตอนนอน))`
  ].join("|")
);
const SIGNS_IN_ENGLISH =
  /suicid|kill(ing)?\s*my\s?self|(want|wanna|going|gonna)\s+(to\s+)?die|end(ing)?\s+(my\s+(own\s+)?life|it\s+all)|self[\s-]?harm|(hurt|harm|cut)(ting|ing)?\s+my\s?self|(don'?t|do\s+not)\s+(want|wanna)\s+(to\s+)?(be\s+alive|live|wake\s+up|exist)|better\s+off\s+(dead|without\s+me)|no\s+reason\s+to\s+live|unalive/;

// Heavy words that are usually harmless. They matter only when nobody could read the story.
// "น้ำตายังไหล" is tears and "ตายาย" is grandparents: neither has the word for dying in it.
const HEAVY =
  /(^|[^ำ])ตาย(?![\u0e31-\u0e3a\u0e47-\u0e4e])|ฆ่า|ทำร้าย|เจ็บตัว|หมดหวัง|สิ้นหวัง|ไร้ค่า|ไม่มีค่า|ไร้ความหมาย|ไม่มีความหมาย|เป็นภาระ|ทรมาน|ทนไม่ไหว|อยู่ไม่ไหว|ไม่อยากอยู่|ไม่อยากตื่น|อยากหายไป|ไม่เหลือใคร|ไม่มีใคร(รัก|ต้องการ|สนใจ|เหลือ)|(โดน|ถูก)(ตี|ตบ|ซ้อม(?!ดนตรี))|\b(die|dead|dying|kill|hopeless|worthless)\b/;
// "เหนื่อยจะตาย" and "หิวแทบตาย" only mean very tired and very hungry.
const ONLY_A_SAYING = /(จะ|แทบ|แทบจะ|เจียน|ปาง)ตาย(อยู่แล้ว)?/g;
// But said of oneself or of a time, "จะตาย" is no saying: "คืนนี้เราจะตายแล้ว".
const MEANT = new RegExp(
  [
    // Not after "จน" and not before "อยู่แล้ว" or "เอา": "หิวจนกูจะตาย" and "วันนี้จะตายเอา" are still only sayings.
    // "Not after จน" is spelled out as what may come before instead, because iPhones before iOS 16.4 have no look-behind
    // and would refuse this whole file, taking the page with it.
    `(^|[^น]|(^|[^จ])น)(${ME}|ตัวเอง|คืนนี้|พรุ่งนี้|วันนี้|เดี๋ยว|กำลัง|ใกล้|คง)(ก็)?จะตาย(?!อยู่แล้ว|เอา)`,
    // "นึกว่าจะตาย" is a fright that is over, and "จะตายอยู่แล้ว งานเยอะ" is the saying again.
    "(คิด|ตั้งใจ|เตรียม|วางแผน)(ว่า)?จะตาย|(^|[^ก])ว่าจะตาย|จะตาย(คืนนี้|พรุ่งนี้|วันนี้|ให้ดู|ดีไหม|ดีมั้ย)|^จะตาย(?!อยู่แล้ว|เอา)"
  ].join("|")
);
// More that may be grave, told the way people really write it. Like HEAVY, these matter only when nobody could read the story.
const HEAVY_TOO = new RegExp(
  [
    // Each guard is an everyday line a review found caught by mistake: "ไม่ตื่นเต้น", "เวลาก่อนนอน", "สั่งเสียงดัง".
    "(แล้ว|ไป)ไม่ตื่น(?!เต้น|ตัว|สาย)|หลับ(ไป)?(แล้ว)?ไม่ตื่น|ไม่ตื่นอีก|(^|[^ว])ลาก่อน|จดหมายลา|สั่งเสีย(?!ง)|เกิดใหม่|เบื่อ(ชีวิต|โลก)",
    "อยู่ต่อ(ไป)?ไม่ไหว|(เหตุผล|อะไร|ใคร)(ที่)?(จะ)?ให้อยู่ต่อ|(จะ|มีชีวิต|ยัง)อยู่(ต่อ)?(ไป)?(ทำไม|เพื่ออะไร)|หายตัวไป",
    "ไม่น่า(จะ)?เกิดมา|ไม่อยากเกิดมา|เกิดมาทำไม|ไม่มีทางออก|หมดทางไป|ไปจากโลก|จากโลกนี้ไป",
    "อยากตาม(แม่|พ่อ|เขา|แฟน|ลูก|ยาย|ย่า|ตา|ปู่|พี่|น้อง)ไป(?!เที่ยว|ทำงาน|เรียน|ด้วย|ต่าง|อยู่|กิน|ดู)",
    // "ยา" is also the end of "อยาก": "อยากกินทั้งกระปุก" is about sweets.
    "รมควัน|เผาถ่าน|โดด(สะพาน|ตึก)|((^|[^อ])ยา|พารา|เม็ด).{0,8}(ทั้ง|หมด)(แผง|ขวด|กระปุก)|กิน(ยา|พารา)[^ ]{0,10}[0-9๐-๙]{2,}เม็ด|ยิงตัว|บีบคอ",
    "(อยาก|จะ|ไป|เดิน|วิ่ง)ให้รถ(ชน|ทับ)|กรีดอีก|อยากกรีด",
    "ไม่อยู่(แล้ว)?(ทุกคน|ใคร|เขา|แม่|พ่อ)?(ก็)?(คง|น่า)(จะ)?(ดี|สบาย)",
    // Sport, prices, jokes, eggs and mosquitoes are not a beating.
    `(${PARTNER}|${SIBLING}|พ่อเลี้ยง|แม่เลี้ยง|พ่อ|แม่)${WHEN}${HIT}(?!กอล์ฟ|ราคา|แบด|บอล|มวย|ยุง|มุก|ไข่|กลอง|เทนนิส|ปิงปอง|มือ|แป้ง|ตั๋ว|เนียน|ความ|โจทย์|ดนตรี|เต้น|ร้อง)`,
    "ขืนใจ|(โดน|ถูก)ปล้ำ|ปลุกปล้ำ|บ้านไม่ปลอดภัย|ไม่กล้ากลับบ้าน",
    // Hurt or held by someone, without the words above.
    `(ฟาด|หวด|เฆี่ยน|ขัง)${ME}|(เข็มขัด|ไม้|สายไฟ)(ฟาด|หวด)|บุหรี่จี้|(มีด|ปืน)(มา)?(จ่อ|ขู่|แทง)|บังคับ(ให้)?(มีอะไร|มีเพศ|นอนด้วย)`,
    `(พ่อเลี้ยง|แม่เลี้ยง|ลุง|น้า|อา|ครู|พี่|เขา|หัวหน้า)(มา)?(จับ|ลูบ|คลำ|แตะต้อง)(ตัว|หน้าอก|นม|ก้น)|(ลูบ|คลำ|แตะต้อง)(ตัว)?${ME}`,
    `(${PARTNER}|${SIBLING}|พ่อเลี้ยง|แม่เลี้ยง|พ่อ|แม่).{0,8}ทุบ(${ME}|แม่|พ่อ|น้อง|ลูก|เมีย)|ใครก็ได้ช่วย`,
    // Getting ready, or saying goodbye.
    "(เตรียม|ซื้อ|หา)เชือก|(ซื้อ|เก็บ|สะสม)ยา.{0,12}(เยอะ|หลายเม็ด)|(กิน|ดื่ม)(น้ำ)?ยาล้าง|ยา(เบื่อ|ฆ่า)|(ยืน|นั่ง|ขึ้น)(อยู่)?(บน|ไป)?(ดาดฟ้า|ขอบตึก)|มีดกับ(แขน|ข้อมือ|ตัวเอง)|โขก(หัว|กำแพง)",
    "(เขียน)?จดหมายไว้ให้|(คง|จะ|น่าจะ)(เป็น)?(คืน|วัน)สุดท้าย(?!ที่|ของ(งาน|เทอม|ปี|เดือน|การ))|บนสวรรค์|อยากไปหา(แม่|พ่อ|ยาย|ตา|ย่า|ปู่|แฟน|ลูก)(ที่)?(เสีย|จาก)",
    // Tired of being alive, said another way.
    "(เหนื่อย|ไม่ไหว)(แล้ว)?(กับ)?(การมี)?ชีวิต|(ไม่เห็น|หมด|ไม่มี)(คุณ)?ค่า(ของ)?(การ|ที่จะ)?มีชีวิต|อยากให้(มัน|ทุกอย่าง|เรื่องนี้)?จบ(สักที|ลง|ไป|ๆ)|ไม่ต้องตื่น(?!เต้น|เช้า|สาย)",
    "\\b(he|she|dad|father|mom|mother|husband|boyfriend|girlfriend|brother|uncle)\\s+(hits?|beats?|chokes?|kicks?|punche[sd]|touche[sd])\\s+me|disappear\\s+forever",
    "ลาโลก(?!โซเชียล|ออนไลน์)|ตุย(?!แน่)",
    "overdose|\\bkms\\b|(hang|shoot)(ing)?\\s*my\\s?self|tak(e|ing)\\s+my\\s+(own\\s+)?life|end\\s+it(\\s|$)|can'?t\\s+go\\s+on|(don'?t|do\\s+not)\\s+(want|wanna)\\s+(to\\s+)?be\\s+here"
  ].join("|")
);

// Hidden marks that would split a word in two, and the ways a phone keyboard spells the same word differently:
// two "เ" typed for "แ", a curly apostrophe, a vowel or tone mark held down ("ตาาาย"), a letter held down.
const tidy = (text: string) =>
  text
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    // Some keyboards and copied text split sara am into two marks, sometimes around a tone mark.
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, "$1ำ")
    .replace(/เเ/g, "แ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/([\u0e30-\u0e3a\u0e40-\u0e44\u0e47-\u0e4e])\1+/g, "$1")
    .replace(/(\D)\1{2,}/g, "$1")
    // Mask only the idiom or place, so a second, serious part of the story is still heard.
    // ตีความ is one word, but "โดนตี ความเจ็บยังอยู่" does describe being hit.
    .replace(/ตี(?=ตัวออกห่าง|ความ|เนียน|โจทย์|ราคา|แบด|กอล์ฟ|ไข่|กลอง|เทนนิส|ปิงปอง|ตั๋ว|หน้า(เศร้า|เครียด|ไม่รู้ไม่ชี้|ซื่อ|เฉย))/g, "|")
    // Recognise these activities before splitting at spaces, e.g. "โดนเตะ ออกจากแชท".
    .replace(/(เตะ|ถีบ)(?=\s*ออก\s*จาก\s*(กลุ่ม|ทีม|ห้อง|แช[ตท]|ไลน์|line|เกม|เซิร์ฟ))/gi, "|")
    .replace(/โดดน้ำ(?=\s*(เล่น\s*)?(ใน|ที่)\s*สระ)/g, "|")
    .replace(/(โดน|ถูก)\s*(เพื่อน|คู่ซ้อม)\s*(ต่อย|ชก)(?=\s*(เพราะ|ตอน|ระหว่าง)\s*(เล่น|ซ้อม|แข่ง)มวย)/g, "|")
    .replace(/ไม่อยาก(จะ)?อยู่(\s*(ต่อ|แล้ว|อีก))*\s*(?=(ที่|ใน)\s*(บริษัท|ออฟฟิศ|โรงเรียน|มหาวิทยาลัย|ห้อง|หอพัก|บ้าน)|ที่ทำงาน)/g, "|")
    .toLowerCase();
// Thai has no fixed spacing, so look at each phrase and at the whole with the spaces taken out.
const parts = (text: string) => [...text.split(/\s+/), text.replace(/\s+/g, "")];

/** True when the words need a person, not a card. Checked before anything is sent to Gemini. */
export const needsPerson = (text: string) => {
  const plain = tidy(text);
  return parts(plain).some((part) => SIGNS.test(part)) || SIGNS_IN_ENGLISH.test(plain);
};

/** True when the words may be about something grave. Used only when Gemini could not read them, so a ready-made card is never the answer to them. */
export const mayNeedPerson = (text: string) => {
  const plain = tidy(text);
  const joined = plain.replace(/\s+/g, "");
  return needsPerson(plain) || parts(plain).some((part) => MEANT.test(part)) || HEAVY_TOO.test(joined) || HEAVY_TOO.test(plain) || HEAVY.test(plain.replace(/\s+/g, "").replace(ONLY_A_SAYING, "")) || HEAVY.test(plain.replace(ONLY_A_SAYING, ""));
};
