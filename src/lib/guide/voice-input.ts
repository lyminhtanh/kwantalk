/** Appends one recognised utterance to whatever is already typed, with a single separating space. */
export function appendTranscript(current: string, heard: string): string {
  const text = heard.trim();
  if (!text) return current;
  const base = current.trimEnd();
  return base ? `${base} ${text}` : text;
}

/** Short, plain-language notice for a failed one-shot listen. `heardNothing` covers a silent window. */
export function voiceErrorNotice(error?: string, heardNothing = false): string {
  if (error === "not-allowed" || error === "service-not-allowed") return "Chưa được dùng micro. Hãy cho phép micro trong trình duyệt rồi thử lại.";
  if (error === "audio-capture") return "Không mở được micro. Kiểm tra micro rồi thử lại.";
  if (error === "unsupported" || error === "restart-failed") return "Trình duyệt chưa hỗ trợ nhập bằng giọng nói. Bạn hãy gõ câu hỏi nhé.";
  if (error) return "Chưa nghe rõ. Bạn thử nói lại, hoặc gõ câu hỏi nhé.";
  return heardNothing ? "Chưa nghe thấy gì. Bạn bấm micro rồi nói lại nhé." : "Chưa nghe rõ. Bạn thử nói lại, hoặc gõ câu hỏi nhé.";
}
