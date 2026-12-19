const STOP_WORDS = new Set([
  "a", "about", "after", "am", "an", "and", "are", "as", "at", "be", "can",
  "do", "does", "for", "from", "get", "give", "help", "how", "i", "in", "is",
  "it", "me", "my", "of", "on", "or", "please", "tell", "that", "the", "their",
  "them", "there", "this", "to", "was", "what", "when", "where", "which",
  "who", "why", "with", "would", "you", "your",
]);

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(value) {
  return normalize(value).split(" ").filter(function (word) {
    return word.length > 1 && !STOP_WORDS.has(word);
  });
}

function matchSupportAnswer(question, answers, role) {
  const normalizedQuestion = normalize(question);
  const queryTokens = Array.from(new Set(tokens(question)));
  if (!queryTokens.length || !Array.isArray(answers)) return null;

  const expandedTokens = new Set(queryTokens);
  if (role === "customer" && /payment detail|bank detail|payout|bank account|account number/.test(normalizedQuestion)) {
    ["customer", "checkout", "card", "paystack"].forEach(function (word) {
      expandedTokens.add(word);
    });
  } else if (role === "vendor" && /payment detail|bank detail|payout|bank account|account number/.test(normalizedQuestion)) {
    ["payout", "bank", "account", "vendor", "add", "update", "save"].forEach(function (word) {
      expandedTokens.add(word);
    });
  }
  if (/sign ?up|register|create account/.test(normalizedQuestion)) {
    ["signup", "account", "create", "email"].forEach(function (word) {
      expandedTokens.add(word);
    });
  }
  if (/rate limit|too many email|email limit/.test(normalizedQuestion)) {
    ["email", "confirmation", "rate", "limit"].forEach(function (word) {
      expandedTokens.add(word);
    });
  }

  let best = null;
  answers.forEach(function (answer) {
    const title = normalize(answer.question);
    const content = normalize((answer.category || "") + " " + (answer.text || ""));
    const titleTokens = new Set(tokens(title));
    const contentTokens = new Set(tokens(content));
    let score = 0;
    let matched = 0;
    expandedTokens.forEach(function (word) {
      if (titleTokens.has(word)) {
        score += 3;
        matched += 1;
      } else if (contentTokens.has(word)) {
        score += 1;
        matched += 1;
      }
    });
    const coverage = matched / expandedTokens.size;
    if (normalizedQuestion.length > 10 && title.indexOf(normalizedQuestion) >= 0) score += 8;
    if (coverage < 0.4 || score < 3) return;
    const relevance = score * coverage;
    if (!best || relevance > best.relevance) {
      best = { answer: answer, relevance: relevance, coverage: coverage };
    }
  });
  return best && best.answer || null;
}

export { matchSupportAnswer };
