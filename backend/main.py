import os
import json
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

# LangGraph Imports
from langgraph.graph import StateGraph, MessagesState, START, END
from langgraph.checkpoint.memory import MemorySaver
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import HumanMessage
from langchain_core.runnables import RunnableConfig


load_dotenv()
api_key=os.environ.get("GEMINI_API_KEY")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],      # Allow ALL origins for local dev
    allow_credentials=False,  # MUST be False if origins is "*"
    allow_methods=["*"],      # Allow GET, POST, OPTIONS, etc.
    allow_headers=["*"],      # Allow all headers
)

class ChatRequest(BaseModel):
    message: str
    thread_id: str 

class ChatResponse(BaseModel):
    reply: str

# Initialize the Gemini LLM 
llm = ChatGoogleGenerativeAI(
    model="gemini-3.5-flash",
    temperature=0,
    api_key=api_key,
    vertexai=False,
    streaming=True,
)

#  Define the Node Function 
async def chatbot_node(state: MessagesState, config: RunnableConfig):
      """Call the LLM with the current conversation history."""
      response = await llm.ainvoke(state["messages"], config)
      return {"messages": [response]}

# --- 3. Compile the Graph ---
builder = StateGraph(MessagesState)
builder.add_node("chatbot", chatbot_node)
builder.add_edge(START, "chatbot")
builder.add_edge("chatbot", END)
graph = builder.compile()


memory = MemorySaver()
graph = builder.compile(checkpointer=memory)


 # Helper to format SSE frames
def sse_pack(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@app.post("/chat")
async def chat(request: ChatRequest):

    config = {"configurable": {"thread_id": request.thread_id}}
    initial_state = {"messages": [("user", request.message)]}

    async def event_generator():
        try:
             # .astream() yields chunks in real-time
            async for chunk, metadata in graph.astream(
                initial_state, 
                config=config, 
                stream_mode="messages"  # This mode gives us the LLM tokens
            ):
                # Extract the text content from the chunk
                text = chunk.content if hasattr(chunk, "content") else ""
                if text:
                    yield sse_pack("token", {"text": text})

             # Signal that the stream is complete
            yield sse_pack("done", {"status": "complete"})
        except Exception as e:
            yield sse_pack("error", {"message": str(e)})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no", # Prevents proxies (like Nginx) from buffering the stream
        }
    )

        
