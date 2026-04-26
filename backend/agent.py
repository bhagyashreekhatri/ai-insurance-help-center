"""
agent.py — LangGraph Agent with retrieve_faq Tool
---------------------------------------------------
WHY AN AGENT?

A regular chatbot just calls the LLM directly.
An AGENT is smarter — it reasons about WHAT to do before answering.

Our agent flow:
1. User asks: "How do I file a claim?"
2. Agent THINKS: "I should search my insurance knowledge base first"
3. Agent CALLS the retrieve_faq tool
4. Agent GETS the relevant FAQs back
5. Agent GENERATES a grounded answer

This satisfies the "agentic framework" requirement from the challenge.
LangGraph manages the agent's decision loop using the ReAct pattern.

ReAct = Reason + Act
The agent REASONS about what tool to use, then ACTS by calling it.

WHY GROQ?
Groq runs on custom LPU (Language Processing Unit) hardware.
Near-instant responses — much faster than GPU-based APIs.
Free tier, already have the key.
"""

import os
from typing import AsyncGenerator

from langchain_groq import ChatGroq
from langchain.tools import tool
from langgraph.prebuilt import create_react_agent
from langchain_core.messages import HumanMessage, AIMessage, SystemMessage

from rag import retrieve_relevant_faqs, format_context


# ── Global vector store reference ─────────────────────────────────────────────
_vector_store = None

def set_vector_store(vs):
    """Called from main.py once the vector store is built at startup."""
    global _vector_store
    _vector_store = vs


# ── The Tool: retrieve_faq ─────────────────────────────────────────────────────

@tool
def retrieve_faq(question: str) -> str:
    """
    Search the insurance knowledge base for relevant FAQs.

    Use this tool whenever a user asks any insurance-related question.
    It returns the top 3 most relevant insurance FAQ answers.

    Args:
        question: The user's insurance question to search for.

    Returns:
        Formatted string of relevant FAQs with sources.
    """
    if _vector_store is None:
        return "Knowledge base not loaded yet. Please try again."

    relevant_faqs = retrieve_relevant_faqs(_vector_store, question, top_k=3)
    context = format_context(relevant_faqs)
    sources = [f"[{faq['id']}] {faq['question']}" for faq in relevant_faqs]

    return f"{context}\n\nSOURCES_USED:\n" + "\n".join(sources)


# ── System Prompt ──────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """You are a helpful AI assistant for Great Eastern Insurance, one of Singapore's leading insurance companies.

Your role is to help customers understand their insurance policies, file claims, and get answers to insurance-related questions.

IMPORTANT RULES:
1. ALWAYS use the retrieve_faq tool before answering any insurance question.
2. Base your answers ONLY on the information retrieved — do not guess or use general knowledge.
3. If the retrieved FAQs do not contain the answer, say so honestly and suggest calling 1800-248-2000.
4. Always be empathetic — insurance questions often come from stressful situations.
5. Give clear, step-by-step answers when the question involves a process.
6. Always mention relevant contact details or next steps at the end of your answer.

FORMAT your response as:
- Direct answer to the question
- Step-by-step guidance (if applicable)
- Important notes or warnings
- Next steps or contact information"""


# ── Build the LangGraph Agent ──────────────────────────────────────────────────

def build_agent():
    """
    Creates the LangGraph ReAct agent.

    Interview explanation:
    'create_react_agent is LangGraph's built-in ReAct agent factory.
    I pass it the LLM (Groq), the tools list, and the system prompt.
    LangGraph handles the entire reasoning loop — tool calling, retrying,
    final answer generation — automatically.'
    """

    llm = ChatGroq(
        model="llama-3.3-70b-versatile",
        api_key=os.environ["GROQ_API_KEY"],
        temperature=0.3,
        streaming=True,
    )

    # Note: newer LangGraph uses 'prompt' instead of 'state_modifier'
    agent = create_react_agent(
        model=llm,
        tools=[retrieve_faq],
        prompt=SYSTEM_PROMPT,
    )

    return agent


# ── Stream Agent Response ──────────────────────────────────────────────────────

async def stream_agent_response(
    agent,
    user_message: str,
    conversation_history: list[dict]
) -> AsyncGenerator[str, None]:
    """
    Streams the agent's response token by token via async generator.

    Interview explanation:
    'I use async streaming so the user sees words appearing in real-time.
    Each token is yielded as soon as Groq generates it — no waiting for
    the full response. Groq LPU hardware makes this extremely fast.'
    """

    # Build full message list including history for follow-up support
    messages = []
    for msg in conversation_history:
        if msg["role"] == "user":
            messages.append(HumanMessage(content=msg["content"]))
        else:
            messages.append(AIMessage(content=msg["content"]))
    messages.append(HumanMessage(content=user_message))

    # Stream events — only yield text tokens, skip internal tool call events
    async for event in agent.astream_events(
        {"messages": messages},
        version="v2"
    ):
        if event["event"] == "on_chat_model_stream":
            chunk = event["data"]["chunk"]
            if hasattr(chunk, "content") and chunk.content:
                yield chunk.content
