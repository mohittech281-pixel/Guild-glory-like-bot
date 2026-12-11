import { InlineKeyboard } from "grammy";
import fs from "node:fs";
import path from "node:path";

const ADMIN_ID = Number(process.env.ADMIN_ID);
const GROUP_ID = Number(process.env.GROUP_ID);

const DB_FILE = path.join(process.cwd(), "guild_glory_data.json");
const waitingForUid = new Set();

function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { users: [], requests: [] };
  }
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

async function isMember(ctx) {
  try {
    const member = await ctx.api.getChatMember(GROUP_ID, ctx.from.id);
    return ["creator", "administrator", "member"].includes(member.status);
  } catch {
    return false;
  }
}

export function registerCommands(bot) {
  bot.command("start", async (ctx) => {
    if (!GROUP_ID || !(await isMember(ctx))) {
      return ctx.reply("⚠️ Please join our Telegram group first.");
    }

    const db = loadDB();

    if (!db.users.some((u) => u.id === ctx.from.id)) {
      db.users.push({
        id: ctx.from.id,
        username: ctx.from.username || "No Username"
      });
      saveDB(db);
    }

    const keyboard = new InlineKeyboard()
      .text("❤️ Send Likes", "likes")
      .row()
      .text("👤 My Profile", "profile");

    await ctx.reply(
      "🔥 GUILD GLORY LIKE BOT 🔥\n\nDeveloper: Rohit Paswan",
      { reply_markup: keyboard }
    );
  });

  bot.callbackQuery("likes", async (ctx) => {
    await ctx.answerCallbackQuery();

    if (!(await isMember(ctx))) {
      return ctx.reply("⚠️ Please join our group first.");
    }

    waitingForUid.add(ctx.from.id);
    await ctx.reply("🎮 Please enter your Free Fire UID:");
  });

  bot.callbackQuery("profile", async (ctx) => {
    await ctx.answerCallbackQuery();

    await ctx.reply(
      `👤 YOUR PROFILE\n\nTelegram ID: ${ctx.from.id}\nUsername: @${ctx.from.username || "Not set"}`
    );
  });

  bot.command("admin", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.reply("⛔ You are not authorised.");
    }

    const db = loadDB();
    const pending = db.requests.filter((r) => r.status === "Pending").length;
    const approved = db.requests.filter((r) => r.status === "Approved").length;
    const rejected = db.requests.filter((r) => r.status === "Rejected").length;

    await ctx.reply(
      `👑 ADMIN PANEL\n\n👥 Total Users: ${db.users.length}\n⏳ Pending: ${pending}\n✅ Approved: ${approved}\n❌ Rejected: ${rejected}`
    );
  });

  bot.on("message:text", async (ctx) => {
    if (!waitingForUid.has(ctx.from.id)) return;

    const uid = ctx.message.text.trim();

    if (!/^\d+$/.test(uid)) {
      return ctx.reply("❌ Invalid UID. Please enter numbers only.");
    }

    waitingForUid.delete(ctx.from.id);

    const db = loadDB();
    const requestId = Date.now().toString();

    db.requests.push({
      id: requestId,
      userId: ctx.from.id,
      uid,
      status: "Pending"
    });

    saveDB(db);

    await ctx.reply("✅ Your UID has been submitted!\n⏳ Waiting for admin approval.");

    const keyboard = new InlineKeyboard()
      .text("✅ Approve", `approve:${requestId}`)
      .text("❌ Reject", `reject:${requestId}`);

    try {
      await ctx.api.sendMessage(
        ADMIN_ID,
        `🎮 NEW UID REQUEST\n\n👤 User: ${ctx.from.first_name}\n🆔 Telegram ID: ${ctx.from.id}\n🔥 Free Fire UID: ${uid}`,
        { reply_markup: keyboard }
      );
    } catch (error) {
      console.error("Admin notification failed:", error);
      await ctx.reply("⚠️ Admin notification could not be sent. Please contact the admin.");
    }
  });

  bot.callbackQuery(/^approve:(\d+)$/, async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery({ text: "Not authorised.", show_alert: true });
    }

    const db = loadDB();
    const request = db.requests.find((r) => r.id === ctx.match[1]);

    if (!request || request.status !== "Pending") {
      return ctx.answerCallbackQuery({ text: "Request already handled." });
    }

    request.status = "Approved";
    saveDB(db);

    await ctx.answerCallbackQuery({ text: "Approved!" });
    await ctx.editMessageText("✅ UID REQUEST APPROVED\n\nUID: " + request.uid);
    await ctx.api.sendMessage(request.userId, "✅ Your UID request has been approved!");
  });

  bot.callbackQuery(/^reject:(\d+)$/, async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery({ text: "Not authorised.", show_alert: true });
    }

    const db = loadDB();
    const request = db.requests.find((r) => r.id === ctx.match[1]);

    if (!request || request.status !== "Pending") {
      return ctx.answerCallbackQuery({ text: "Request already handled." });
    }

    request.status = "Rejected";
    saveDB(db);

    await ctx.answerCallbackQuery({ text: "Rejected!" });
    await ctx.editMessageText("❌ UID REQUEST REJECTED\n\nUID: " + request.uid);
    await ctx.api.sendMessage(request.userId, "❌ Your UID request has been rejected.");
  });
}
