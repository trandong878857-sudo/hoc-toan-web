#!/usr/bin/env bun
// CLI đặt / đặt lại mật khẩu owner — chạy qua SSH trên server:
//   bun run owner:reset
// Hỏi mật khẩu 2 lần (không hiện ký tự, chỉ hiện *). Không in mật khẩu ra
// log hay terminal. Đặt xong thì mọi phiên đăng nhập owner cũ bị vô hiệu.
import { join, resolve } from "node:path";
import {
  MIN_OWNER_PASSWORD_LENGTH,
  isOwnerConfigured,
  setOwnerPassword,
} from "./owner";

const STANDALONE_DIR = resolve(join(import.meta.dir, "..", "..", ".."));

let pipedLines: string[] | null = null;

/** Đọc 1 dòng mật khẩu: qua TTY thì ẩn ký tự (hiện *), qua pipe thì đọc dòng. */
async function readPasswordHidden(promptText: string): Promise<string> {
  process.stdout.write(promptText);
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    if (pipedLines === null) {
      const text = await new Response(Bun.stdin).text();
      pipedLines = text.split(/\r?\n/);
    }
    const line = pipedLines.shift() ?? "";
    process.stdout.write("\n");
    return line;
  }
  stdin.setRawMode(true);
  let password = "";
  try {
    for await (const chunk of stdin) {
      const s = chunk.toString("utf-8");
      for (const ch of s) {
        if (ch === "\n" || ch === "\r") {
          process.stdout.write("\n");
          return password;
        }
        if (ch === "\u0003") {
          // Ctrl-C
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (password.length > 0) {
            password = password.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        password += ch;
        process.stdout.write("*");
      }
    }
  } finally {
    stdin.setRawMode(false);
  }
  return password;
}

async function main() {
  if (isOwnerConfigured(STANDALONE_DIR)) {
    console.log(
      "Tài khoản owner ĐÃ có mật khẩu — lệnh này sẽ ĐẶT LẠI mật khẩu (mọi phiên đăng nhập cũ bị vô hiệu).",
    );
  } else {
    console.log(
      "Tài khoản owner CHƯA có mật khẩu — lệnh này đặt mật khẩu lần đầu.",
    );
  }
  const p1 = await readPasswordHidden(
    `Mật khẩu owner mới (từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự): `,
  );
  if (p1.length < MIN_OWNER_PASSWORD_LENGTH) {
    console.error(
      `Mật khẩu phải từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự trở lên — chưa đổi gì.`,
    );
    process.exit(1);
  }
  const p2 = await readPasswordHidden("Nhập lại mật khẩu: ");
  if (p1 !== p2) {
    console.error("Hai lần nhập không khớp — chưa đổi gì.");
    process.exit(1);
  }
  await setOwnerPassword(STANDALONE_DIR, p1);
  console.log("Đã đặt mật khẩu owner.");
  console.log(
    "Đăng nhập bằng: POST /owner/login với { password } (hoặc form đăng nhập trên trang web).",
  );
  console.log("Đổi lại sau này: chạy lại `bun run owner:reset` qua SSH.");
}

main().catch((err) => {
  console.error("Lỗi:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
