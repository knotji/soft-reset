import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { moods } from "@/lib/moods";
import { siteName, studio } from "@/lib/site";
import { th } from "@/lib/thai";

const title = `${siteName} คืออะไร ใช้ยังไง และสิ่งที่คุณพิมพ์ไปไหนบ้าง`;
const description = "Soft Reset เป็นเว็บเล็ก ๆ สำหรับพักใจหนึ่งนาที เลือกว่าใจเป็นยังไง หายใจด้วยกันหนึ่งรอบ แล้วรับการ์ดปลอบใจ อ่านว่าใช้ยังไง และใครเป็นคนเขียนการ์ด";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  openGraph: { title, description, siteName, url: "/about", locale: "th_TH", type: "article", images: [{ url: "/preview.jpg", width: 1200, height: 630, alt: siteName }] },
  twitter: { card: "summary_large_image", title, description, images: ["/preview.jpg"] }
};

const look = moods[0];

export default function About() {
  return (
    <main className="about" style={{ "--page": look.page, "--card": look.card, "--ink": look.ink } as CSSProperties}>
      <h1>{`${siteName} คืออะไร`}</h1>
      <p>{th("Soft Reset เป็นเว็บเล็ก ๆ สำหรับพักใจสักหนึ่งนาที ในวันที่เหนื่อย คิดมาก หรือแค่อยากมีอะไรมาบอกว่าไม่เป็นไร ไม่ต้องตอบให้เก่ง แค่เลือกว่าตอนนี้ใจเป็นยังไง")}</p>

      <h2>ใช้ยังไง</h2>
      <ol>
        <li>เลือกความรู้สึกที่ใกล้ใจที่สุด จะพิมพ์เล่าเพิ่มหรือไม่เล่าก็ได้</li>
        <li>หายใจเข้าออกช้า ๆ ไปด้วยกันหนึ่งรอบ</li>
        <li>รับการ์ดหนึ่งใบ มีข้อความสั้น ๆ กับสิ่งเล็ก ๆ ให้ลองทำตอนนั้นเลย</li>
        <li>เก็บการ์ดเป็นภาพไว้ดูเอง หรือส่งให้คนที่อยากให้ได้พัก</li>
      </ol>

      <h2>สิ่งที่คุณพิมพ์ไปไหนบ้าง</h2>
      <p>{th("เราไม่เก็บสิ่งที่คุณพิมพ์ไว้ที่เรา การ์ดใบล่าสุดจะอยู่ในเครื่องของคุณเท่านั้น Gemini ของ Google จะอ่านอารมณ์ที่คุณเลือกและข้อความที่ส่งเพื่อเขียนการ์ด แม้เลือกแค่อารมณ์ก็ส่งตัวเลือกนั้นด้วย Google อาจเก็บข้อมูลไว้พัฒนาบริการ ไม่ต้องใส่ชื่อใครนะ")}</p>

      <h2>ใครเขียนการ์ด</h2>
      <p>{th("การ์ดส่วนใหญ่ Gemini ของ Google เขียนจากสิ่งที่คุณเลือกและเล่ามา ถ้าตอนนั้นเขียนให้ไม่ได้ เราจะหยิบการ์ดที่เราเขียนไว้เองมาให้ และบอกไว้บนหน้าจอเสมอว่าใบนั้นใครเขียน")}</p>

      <h2>ถ้าเรื่องมันหนักกว่าการ์ดหนึ่งใบ</h2>
      <p>{th("การ์ดตั้งใจให้เป็นเพื่อน ไม่ได้ตัดสินว่าคุณเป็นยังไง และไม่ใช่การรักษา ถ้าสิ่งที่เล่ามาหนักเกินกว่าการ์ดจะตอบได้ เราจะชวนให้คุยกับคนที่พร้อมฟังแทน")}</p>

      <h2>ต้องจ่ายไหม</h2>
      <p>{th("ไม่ต้องจ่าย และไม่ต้องสมัครอะไร")}</p>

      <div className="row">
        <Link className="go" href="/">
          ไปพักใจสักนาที
        </Link>
      </div>
      <p className="tiny">
        ถ้าใจหนักจนอยากมีคนฟัง สายด่วนสุขภาพจิต <a href="tel:1323">1323</a> ฟรี ทั้งวันทั้งคืน
      </p>
      <p className="tiny">
        ทำโดย <a href={studio.url}>{studio.name}</a>
      </p>
    </main>
  );
}
