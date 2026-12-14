export async function requestGemini(prompt, { apiKey = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", fetchImpl = fetch, responseSchema } = {}) {
  if (!apiKey) {
    const error = new Error("Gemini assistance is unavailable. Set GEMINI_API_KEY on the server to enable it.");
    error.status = 503;
    error.code = "AI_UNAVAILABLE";
    throw error;
  }
  let response;
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], ...(responseSchema ? { generationConfig: { responseMimeType: "application/json", responseSchema } } : {}) }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (cause) {
    const error = new Error(cause?.name === "TimeoutError" || cause?.name === "AbortError"
      ? "Gemini took too long to respond. Please try again."
      : "Gemini could not be reached. Check the server's internet connection.");
    error.status = 502;
    error.code = "AI_REQUEST_FAILED";
    throw error;
  }
  if (!response.ok) {
    let providerMessage = "";
    try {
      const body = await response.json();
      providerMessage = String(body?.error?.message || "").toLowerCase();
    } catch {
      // Provider error bodies are optional; never expose raw responses or credentials.
    }

    let message = "Gemini request failed. Check the server's Gemini model and API key configuration.";
    let status = 502;
    if (response.status === 429) {
      message = "Gemini rate limit or quota reached. Check the Gemini API quota and try again later.";
      status = 429;
    } else if (response.status === 503) {
      message = "Gemini is temporarily unavailable. Wait a little and retry validation.";
      status = 503;
    } else if (response.status === 401 || response.status === 403) {
      message = "Gemini rejected the API key or this key lacks Generative Language API access. Check the key and its API restrictions.";
      status = 502;
    } else if (response.status === 404 || providerMessage.includes("model")) {
      message = "The configured Gemini model is unavailable for this API key. Check GEMINI_MODEL and the models enabled for this key.";
      status = 502;
    }

    const error = new Error(message);
    error.status = status;
    error.code = "AI_REQUEST_FAILED";
    throw error;
  }
  let data;
  try { data = await response.json(); } catch {
    const error = new Error("Gemini returned an invalid response payload.");
    error.status = 502;
    error.code = "AI_INVALID_RESPONSE";
    throw error;
  }
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
  if (!text) {
    const error = new Error("Gemini returned an empty or invalid response.");
    error.status = 502;
    error.code = "AI_INVALID_RESPONSE";
    throw error;
  }
  return text;
}

export function parseGeminiJson(text) {
  const normalized = String(text).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(normalized); } catch {
    const error = new Error("Gemini returned invalid structured data.");
    error.status = 502;
    error.code = "AI_INVALID_RESPONSE";
    throw error;
  }
}
