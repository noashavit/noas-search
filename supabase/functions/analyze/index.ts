import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.3.3";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { z } from "npm:zod@3.25.76";

const resultSchema = z.object({
  title: z.string(),
  snippet: z.string(),
  link: z.string().url(),
});
const bodySchema = z.object({
  query: z.string().trim().min(1).max(1000),
  searchType: z.enum(["topic", "person"]).default("topic"),
  google: z.array(resultSchema).max(100).default([]),
  linkedin: z.array(resultSchema).max(100).default([]),
  trends: z.array(z.object({
    date: z.string(),
    values: z.array(z.object({ extracted_value: z.number() })),
  })).max(1000).default([]),
});

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: parsed.error.flatten().fieldErrors }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { query, searchType, google, trends, linkedin } = parsed.data;

    const isPerson = searchType === "person";

    const linkInstruction = isPerson
      ? "Do NOT include markdown links to external websites, tools, or services. However, when you quote or reference a specific LinkedIn post from the data below, you MUST wrap the quote or post title in a markdown link to that post's URL. For example: [\"59% of employees use unapproved AI tools\"](https://linkedin.com/posts/...)."
      : "When you mention specific tools, services, websites, companies, or people, include a markdown link to their homepage or relevant page. For example: [SerpAPI](https://serpapi.com), [LinkedIn](https://linkedin.com). Also link to sources from the Google results data when substantiating claims.";

    const socialSection = (linkedin && linkedin.length > 0)
      ? `3. **Recent Activity** — Summarize any notable LinkedIn activity or lack thereof.`
      : `3. **Recent Activity** — Note the absence of recent social media activity.`;

    const socialData = (linkedin && linkedin.length > 0)
      ? `LinkedIn Posts: ${JSON.stringify(linkedin.slice(0, 5).map((p) => ({ title: p.title, snippet: p.snippet, link: p.link })))}`
      : `No social media posts found.`;

    const prompt = `You are a senior market/reputation analyst. Given SERP data for the query "${query}", write a concise analyst briefing (3-5 short paragraphs, ~200 words total).

Structure:
1. **Overview** — Who/what is this and their current positioning based on top Google results.
2. **Trend Analysis** — Interpret the Google Trends data. Is interest rising, falling, spiking? Call out any notable inflection points.
${socialSection}
4. **Key Takeaway** — One bold sentence summarizing the most important insight.

IMPORTANT: ${linkInstruction} Use plain language, be specific about data points, and highlight anything unusual or noteworthy.

DATA:
Top Google Results: ${JSON.stringify(google.slice(0, 5).map((r) => ({ title: r.title, snippet: r.snippet, link: r.link })))}

Google Trends (monthly interest values): ${JSON.stringify(trends.slice(-6).map((t) => ({ date: t.date, value: t.values?.[0]?.extracted_value })))}

${socialData}`;

    const response = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: "You are a concise, data-driven analyst. Write in markdown. Be specific and avoid filler.",
      input: [{ role: "user", content: prompt }],
    });

    let text = "";
    let refusal = false;
    let meta = {};
    // Consume the native stream fully while preserving the client's JSON response.
    for await (const event of response) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.refusal.done") refusal = true;
      if (event.type === "response.completed") {
        meta = { response_id: event.response.id, status: event.response.status, usage: event.response.usage };
      }
    }
    const summary = refusal ? "The model declined to generate this summary." : text.trim() || "Unable to generate summary.";
    console.log("Analyze meta:", JSON.stringify(meta));

    return new Response(JSON.stringify({ summary, meta }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Analyze error:", error instanceof GatewayError ? error.toJSON() : error);
    return new Response(
      JSON.stringify({ error: error instanceof GatewayError
        ? "Unable to generate analysis. Please try again later."
        : "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
