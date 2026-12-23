import "dotenv/config";

const getOpenAIResponse = async(message) => {
    if (!process.env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is not configured");
    }

    const options = {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [{
                role: "user",
                content: message.trim()
            }]
        })
    };

    const response = await fetch("https://api.openai.com/v1/chat/completions", options);
    const data = await response.json();

    if (!response.ok) {
        const apiMessage = data?.error?.message || "OpenAI request failed";
        throw new Error(apiMessage);
    }

    const reply = data?.choices?.[0]?.message?.content;
    if (!reply) {
        throw new Error("OpenAI returned an empty response");
    }

    return reply;
}

export default getOpenAIResponse;