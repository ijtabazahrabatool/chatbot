const API_URL = import.meta.env.VITE_API_URL;




export async function streamChat(message, threadId, onToken, onDone, onError) {
  try {
    const res = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, thread_id: threadId }),
    });

    if (!res.ok)
      throw new Error(`Request failed: ${res.status} ${res.statusText}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      // Append the new chunk to our buffer
      buffer += decoder.decode(value, { stream: true });

      // Split by the SSE delimiter 
      const lines = buffer.split("\n");

      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;

        if (line.startsWith("data: ")) {
          const dataStr = line.slice(6);

          try{
             const data = JSON.parse(dataStr);

             if (data.text) {
              onToken(data.text);
            } else if (data.status === "complete") {
              onDone();
            } else if (data.message) {
              onError(new Error(data.message));
            }
          }catch (e){
            console.error("Failed to parse line:", line);
          }
        }
      }
    }
  } catch (err) {
    onError(err);
  }
}
