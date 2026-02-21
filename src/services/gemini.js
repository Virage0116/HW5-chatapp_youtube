import { GoogleGenerativeAI } from '@google/generative-ai';
import { CSV_TOOL_DECLARATIONS } from './csvTools';

const genAI = new GoogleGenerativeAI(process.env.REACT_APP_GEMINI_API_KEY || '');

const MODEL = 'gemini-2.5-flash';

const SEARCH_TOOL = { googleSearch: {} };
const CODE_EXEC_TOOL = { codeExecution: {} };

export const CODE_KEYWORDS = /\b(plot|chart|graph|analyz|statistic|regression|correlat|histogram|visualiz|calculat|compute|run code|write code|execute|pandas|numpy|matplotlib|csv|data)\b/i;

export const IMAGE_KEYWORDS = /\b(generat|creat|make|draw|design|paint|sketch|illustrat|render)\w*\s+.{0,20}\b(image|picture|photo|illustration|graphic|artwork|poster|logo|icon|banner|portrait|cartoon|wallpaper|meme|visual)\b/i;

const IMAGE_GEN_MODEL = 'gemini-2.0-flash-exp-image-generation';

const IMAGE_TOOL_DECLARATION = {
  name: 'generateImage',
  description: 'Generate an image from a detailed text description. Call this when the user asks to create, generate, draw, design, paint, sketch, or make any kind of image, picture, illustration, or graphic. You can also modify or restyle a reference image the user has attached.',
  parameters: {
    type: 'OBJECT',
    properties: {
      prompt: {
        type: 'STRING',
        description: 'A detailed, specific description of the image to generate. Include style, composition, colors, mood, and subject details. If the user provided a reference image, describe the desired modifications.',
      },
    },
    required: ['prompt'],
  },
};

let cachedPrompt = null;

async function loadSystemPrompt() {
  if (cachedPrompt) return cachedPrompt;
  try {
    const res = await fetch('/prompt_chat.txt');
    cachedPrompt = res.ok ? (await res.text()).trim() : '';
  } catch {
    cachedPrompt = '';
  }
  return cachedPrompt;
}

// Yields:
//   { type: 'text', text }           — streaming text chunks
//   { type: 'fullResponse', parts }  — when code was executed; replaces streamed text
//   { type: 'grounding', data }      — Google Search metadata
//
// fullResponse parts: { type: 'text'|'code'|'result'|'image', ... }
//
// useCodeExecution: pass true to use codeExecution tool (CSV/analysis),
//                   false (default) to use googleSearch tool.
// Note: Gemini does not support both tools simultaneously.
export const streamChat = async function* (history, newMessage, imageParts = [], useCodeExecution = false, userName = '') {
  let systemInstruction = await loadSystemPrompt();
  if (userName) systemInstruction += `\n\nThe user's name is ${userName}. Greet them by their full name in your first message of each conversation.`;
  const tools = useCodeExecution ? [CODE_EXEC_TOOL] : [SEARCH_TOOL];
  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools,
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  const parts = [
    { text: newMessage },
    ...imageParts.map((img) => ({
      inlineData: { mimeType: img.mimeType || 'image/png', data: img.data },
    })),
  ].filter((p) => p.text !== undefined || p.inlineData !== undefined);

  const result = await chat.sendMessageStream(parts);

  // Stream text chunks for live display
  for await (const chunk of result.stream) {
    const chunkParts = chunk.candidates?.[0]?.content?.parts || [];
    for (const part of chunkParts) {
      if (part.text) yield { type: 'text', text: part.text };
    }
  }

  // After stream: inspect all response parts
  const response = await result.response;
  const allParts = response.candidates?.[0]?.content?.parts || [];

  const hasCodeExecution = allParts.some(
    (p) =>
      p.executableCode ||
      p.codeExecutionResult ||
      (p.inlineData && p.inlineData.mimeType?.startsWith('image/'))
  );

  if (hasCodeExecution) {
    // Build ordered structured parts to replace the streamed text
    const structuredParts = allParts
      .map((p) => {
        if (p.text) return { type: 'text', text: p.text };
        if (p.executableCode)
          return {
            type: 'code',
            language: p.executableCode.language || 'PYTHON',
            code: p.executableCode.code,
          };
        if (p.codeExecutionResult)
          return {
            type: 'result',
            outcome: p.codeExecutionResult.outcome,
            output: p.codeExecutionResult.output,
          };
        if (p.inlineData)
          return { type: 'image', mimeType: p.inlineData.mimeType, data: p.inlineData.data };
        return null;
      })
      .filter(Boolean);

    yield { type: 'fullResponse', parts: structuredParts };
  }

  // Grounding metadata (search sources)
  const grounding = response.candidates?.[0]?.groundingMetadata;
  if (grounding) {
    console.log('[Search grounding]', grounding);
    yield { type: 'grounding', data: grounding };
  }
};

// ── Function-calling chat for CSV tools ───────────────────────────────────────
// Gemini picks a tool + args → executeFn runs it client-side (free) → Gemini
// receives the result and returns a natural-language answer.
//
// executeFn(toolName, args) → plain JS object with the result
// Returns the final text response from the model.

export const chatWithCsvTools = async (history, newMessage, csvHeaders, executeFn, userName = '') => {
  let systemInstruction = await loadSystemPrompt();
  if (userName) systemInstruction += `\n\nThe user's name is ${userName}. Greet them by their full name in your first message of each conversation.`;
  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools: [{ functionDeclarations: CSV_TOOL_DECLARATIONS }],
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  // Include column names so the model can match user intent to exact column names
  const msgWithContext = csvHeaders?.length
    ? `[CSV columns: ${csvHeaders.join(', ')}]\n\n${newMessage}`
    : newMessage;

  let response = (await chat.sendMessage(msgWithContext)).response;

  // Accumulate chart payloads and a log of every tool call made
  const charts = [];
  const toolCalls = [];

  // Function-calling loop (Gemini may chain multiple tool calls)
  for (let round = 0; round < 5; round++) {
    const parts = response.candidates?.[0]?.content?.parts || [];
    const funcCall = parts.find((p) => p.functionCall);
    if (!funcCall) break;

    const { name, args } = funcCall.functionCall;
    console.log('[CSV Tool]', name, args);
    const toolResult = executeFn(name, args);
    console.log('[CSV Tool result]', toolResult);

    // Log the call for persistence
    toolCalls.push({ name, args, result: toolResult });

    // Capture chart payloads so the UI can render them
    if (toolResult?._chartType) {
      charts.push(toolResult);
    }

    response = (
      await chat.sendMessage([
        { functionResponse: { name, response: { result: toolResult } } },
      ])
    ).response;
  }

  return { text: response.text(), charts, toolCalls };
};

// ── Function-calling chat for JSON tools ─────────────────────────────────────

const JSON_TOOL_DECLARATIONS = [
  {
    name: 'plot_metric_vs_time',
    description:
      'Plot any numeric metric over time for video data loaded from a JSON file. ' +
      'Use the exact field names from the [JSON fields: ...] header. ' +
      'Common fields: viewCount, likeCount, commentCount. The time axis uses releaseDate.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric: {
          type: 'STRING',
          description:
            'Exact field name of the numeric metric to plot on the Y axis, e.g. "viewCount", "likeCount", "commentCount".',
        },
        chartType: {
          type: 'STRING',
          description: 'Chart style: "line" for trends, "bar" for comparisons. Default: "line".',
        },
        title: {
          type: 'STRING',
          description: 'Human-readable chart title, e.g. "Views Over Time".',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'play_video',
    description:
      'Find a video from the loaded channel data and display a clickable card. ' +
      'The user can specify a video by partial title, ordinal position (e.g. "first", "third"), ' +
      'or a ranking criterion (e.g. "most viewed", "most liked"). ' +
      'Provide exactly ONE of: title, index, or sortBy.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: {
          type: 'STRING',
          description: 'Partial or full video title to search for (case-insensitive match).',
        },
        index: {
          type: 'NUMBER',
          description: 'Zero-based position in the data array. 0 = first/most recent, 1 = second, etc.',
        },
        sortBy: {
          type: 'STRING',
          description: 'Numeric field to sort by when finding best/worst, e.g. "viewCount", "likeCount", "commentCount".',
        },
        sortOrder: {
          type: 'STRING',
          description: '"desc" for most/best (default), "asc" for least/worst.',
        },
      },
    },
  },
  {
    name: 'compute_stats_json',
    description:
      'Compute descriptive statistics (mean, median, standard deviation, min, max, count) for any numeric field in the loaded JSON data. ' +
      'Use the exact field name from the [JSON fields: ...] header. ' +
      'Common fields: viewCount, likeCount, commentCount.',
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description: 'Exact field name of the numeric field, e.g. "viewCount", "likeCount", "commentCount".',
        },
      },
      required: ['field'],
    },
  },
];

export const chatWithJsonTools = async (history, newMessage, jsonKeys, executeFn, userName = '') => {
  let systemInstruction = await loadSystemPrompt();
  if (userName) systemInstruction += `\n\nThe user's name is ${userName}. Greet them by their full name in your first message of each conversation.`;

  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools: [{ functionDeclarations: JSON_TOOL_DECLARATIONS }],
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  const msgWithContext = jsonKeys?.length
    ? `[JSON fields: ${jsonKeys.join(', ')}]\n\n${newMessage}`
    : newMessage;

  let response = (await chat.sendMessage(msgWithContext)).response;

  const charts = [];
  const videoCards = [];
  const toolCalls = [];

  for (let round = 0; round < 5; round++) {
    const parts = response.candidates?.[0]?.content?.parts || [];
    const funcCall = parts.find((p) => p.functionCall);
    if (!funcCall) break;

    const { name, args } = funcCall.functionCall;
    console.log('[JSON Tool]', name, args);
    const toolResult = executeFn(name, args);
    console.log('[JSON Tool result]', toolResult);

    toolCalls.push({ name, args, result: toolResult });

    if (toolResult?._chartType) {
      charts.push(toolResult);
    }
    if (toolResult?._videoCard) {
      videoCards.push(toolResult);
    }

    response = (
      await chat.sendMessage([
        { functionResponse: { name, response: { result: toolResult } } },
      ])
    ).response;
  }

  return { text: response.text(), charts, videoCards, toolCalls };
};

// ── Function-calling chat for image generation ──────────────────────────────
// Gemini decides when to call generateImage → we call the image-gen model →
// return result text + any generated images for the UI to display.

export const chatWithImageTool = async (history, newMessage, imageParts = [], userName = '') => {
  let systemInstruction = await loadSystemPrompt();
  if (userName) systemInstruction += `\n\nThe user's name is ${userName}. Greet them by their full name in your first message of each conversation.`;

  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools: [{ functionDeclarations: [IMAGE_TOOL_DECLARATION] }],
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  const parts = [
    { text: newMessage },
    ...imageParts.map((img) => ({
      inlineData: { mimeType: img.mimeType || 'image/png', data: img.data },
    })),
  ].filter((p) => p.text !== undefined || p.inlineData !== undefined);

  let response = (await chat.sendMessage(parts)).response;
  const generatedImages = [];

  for (let round = 0; round < 3; round++) {
    const respParts = response.candidates?.[0]?.content?.parts || [];
    const funcCall = respParts.find((p) => p.functionCall);
    if (!funcCall) break;

    const { name, args } = funcCall.functionCall;
    if (name === 'generateImage') {
      console.log('[Image Tool] generating:', args.prompt?.slice(0, 100));
      try {
        const imgModel = genAI.getGenerativeModel({
          model: IMAGE_GEN_MODEL,
          generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
        });

        const imgParts = [{ text: args.prompt }];
        if (imageParts.length > 0) {
          imgParts.push(
            ...imageParts.map((img) => ({
              inlineData: { mimeType: img.mimeType || 'image/png', data: img.data },
            }))
          );
        }

        const imgResult = await imgModel.generateContent(imgParts);
        const imgRespParts = imgResult.response.candidates?.[0]?.content?.parts || [];
        for (const p of imgRespParts) {
          if (p.inlineData) {
            generatedImages.push({ mimeType: p.inlineData.mimeType, data: p.inlineData.data });
          }
        }

        response = (
          await chat.sendMessage([
            {
              functionResponse: {
                name,
                response: {
                  result: generatedImages.length > 0
                    ? 'Image generated successfully and displayed to the user.'
                    : 'Image generation produced no output.',
                },
              },
            },
          ])
        ).response;
      } catch (err) {
        console.error('[Image Tool] error:', err);
        response = (
          await chat.sendMessage([
            { functionResponse: { name, response: { result: `Image generation failed: ${err.message}` } } },
          ])
        ).response;
      }
    }
  }

  return { text: response.text(), generatedImages };
};
