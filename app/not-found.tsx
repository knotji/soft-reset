import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { moods } from "@/lib/moods";

export const metadata: Metadata = { title: "ไม่พบหน้านี้" };
const look = moods[0];

/** An address that leads nowhere: say so in Thai, and show the way home. */
export default function NotFound() {
  return (
    <main className="about" style={{ "--page": look.page, "--card": look.card, "--ink": look.ink } as CSSProperties}>
      <h1>ไม่พบหน้านี้</h1>
      <p>ลิงก์อาจพิมพ์ผิดหรือถูกย้ายไปแล้ว กลับไปหน้าแรกแล้วพักใจกันสักนาทีนะ</p>
      <div className="row">
        <Link className="go" href="/">
          ไปหน้าแรก
        </Link>
      </div>
    </main>
  );
}
