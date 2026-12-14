"use strict";

function nigeriaLocalParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const result = {};
  parts.forEach(function (part) { result[part.type] = part.value; });
  return result;
}

function nigeriaLocalMidnight(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || !validDateString(value)) throw Object.assign(new Error("Choose a valid date range."), { status: 400 });
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Date(date.getTime() - 60 * 60 * 1000);
}

function validDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateString(date) {
  return date.toISOString().slice(0, 10);
}

function nigeriaLocalDateString(date) {
  const parts = nigeriaLocalParts(date);
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function resolveRange(query, nowValue) {
  const now = nowValue ? new Date(nowValue) : new Date();
  const today = nigeriaLocalParts(now);
  const todayString = today.year + "-" + today.month + "-" + today.day;
  const todayStart = nigeriaLocalMidnight(todayString);
  const preset = String(query.range || "30d");
  let start;
  let end = now;
  let previousStart;
  let previousEnd;

  if (preset === "today") {
    start = todayStart;
    previousStart = new Date(todayStart.getTime() - 86400000);
    previousEnd = todayStart;
  } else if (preset === "7d" || preset === "30d") {
    const days = preset === "7d" ? 7 : 30;
    start = new Date(todayStart.getTime() - (days - 1) * 86400000);
    previousStart = new Date(start.getTime() - days * 86400000);
    previousEnd = start;
  } else if (preset === "this_month") {
    start = nigeriaLocalMidnight(today.year + "-" + today.month + "-01");
    const previousMonthEnd = start;
    const previousMonthStartDate = new Date(Date.UTC(Number(today.year), Number(today.month) - 2, 1));
    previousStart = nigeriaLocalMidnight(dateString(previousMonthStartDate));
    previousEnd = previousMonthEnd;
  } else if (preset === "custom") {
    const from = String(query.from || "");
    const to = String(query.to || "");
    if (!from || !to || from > to) throw Object.assign(new Error("Choose a valid custom date range."), { status: 400 });
    start = nigeriaLocalMidnight(from);
    end = new Date(nigeriaLocalMidnight(to).getTime() + 86400000);
    const length = end.getTime() - start.getTime();
    previousStart = new Date(start.getTime() - length);
    previousEnd = start;
  } else {
    throw Object.assign(new Error("Choose today, 7d, 30d, this_month, or a valid custom range."), { status: 400 });
  }
  return {
    preset: preset,
    from: start.toISOString(),
    to: end.toISOString(),
    previous_from: previousStart.toISOString(),
    previous_to: previousEnd.toISOString(),
    from_date: nigeriaLocalDateString(start),
    to_date: nigeriaLocalDateString(new Date(end.getTime() - 1)),
    previous_from_date: nigeriaLocalDateString(previousStart),
    previous_to_date: nigeriaLocalDateString(new Date(previousEnd.getTime() - 1)),
  };
}

module.exports = { resolveRange, validDateString };
