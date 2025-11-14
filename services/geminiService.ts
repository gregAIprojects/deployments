

import { GoogleGenAI, Type } from "@google/genai";
import type { AnalysisResult, AnalyticsSummary, User, WordTimestamp } from '../types';
import { extractAgentNameFromTranscript } from "../utils/exportUtils";

/**
 * Per the coding guidelines, the API key is available directly in the execution context
 * via process.env.API_KEY. The serverless function for fetching the key is removed.
 * A single instance of the GoogleGenAI client is created and reused.
 */
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Returns the singleton instance of the GoogleGenAI client.
 */
const getAi = (): GoogleGenAI => ai;


export async function analyzeTranscript(transcript: string, campaign: string): Promise<AnalysisResult> {
  const ai = getAi();
  const extractedAgentName = extractAgentNameFromTranscript(transcript);

  let prompt: string;
  let schema: any;

  if (campaign === 'banking') {
    const bankingCallTypeSchema = {
        type: Type.STRING,
        description: `Categorize the call into one of the following predefined categories for Banking. Choose the most relevant category.
Allowed categories:
- Account Balance Inquiry
- Transaction History Request
- Report Lost/Stolen Card
- Fraud/Dispute a Charge
- Online Banking Support
- New Account Opening
- Loan/Credit Inquiry
- General Information`
    };

    schema = {
      type: Type.OBJECT,
      properties: {
        callDetails: {
          type: Type.OBJECT,
          description: "Key details about the call extracted from the transcript. If a detail is not present, provide a reasonable default like 'N/A' or a placeholder.",
          properties: {
            agentName: { type: Type.STRING, description: "The name of the call center agent." },
            callId: { type: Type.STRING, description: "The unique identifier for the call." },
            callDuration: { type: Type.STRING, description: "The total duration of the call in MM:SS format." },
            callDateTime: { type: Type.STRING, description: "The date and time the call took place, in ISO 8601 format." },
          },
          required: ['agentName', 'callId', 'callDuration', 'callDateTime']
        },
        summary: { type: Type.STRING, description: "A brief summary of the entire call." },
        callType: bankingCallTypeSchema,
        rootCause: { type: Type.STRING, description: "The underlying reason for the customer's call after investigation." },
        customerSentiment: {
          type: Type.OBJECT,
          description: "Analysis of the customer's sentiment throughout the call, based on their statements only (not the agent's). The sum of percentages should be close to 100.",
          properties: {
            positivePercentage: { type: Type.NUMBER, description: "The percentage of the customer's statements that were positive. An integer between 0 and 100." },
            negativePercentage: { type: Type.NUMBER, description: "The percentage of the customer's statements that were negative. An integer between 0 and 100." },
            positiveCount: { type: Type.INTEGER, description: "The total count of distinct positive statements made by the customer." },
            negativeCount: { type: Type.INTEGER, description: "The total count of distinct negative statements made by the customer." },
          },
          required: ['positivePercentage', 'negativePercentage', 'positiveCount', 'negativeCount']
        },
        holdOrSilenceCount: { type: Type.INTEGER, description: "The number of times the agent placed the customer on hold or there were significant periods of silence." },
        agentPerformance: {
          type: Type.OBJECT,
          properties: {
            corePillars: {
              type: Type.OBJECT,
              description: "Detailed analysis of the agent's performance based on the core pillars for the banking campaign.",
              properties: {
                  accountVerification: {
                      type: Type.OBJECT,
                      properties: {
                        clientNameVerified: { type: Type.BOOLEAN, description: "True if the agent asked for the client's full name or if the client proactively provided it. This is a mandatory first step." },
                        verificationScore: { type: Type.INTEGER, description: "Score from 0-100. The score is 100 ONLY IF the verification process was explicitly triggered (agent asks for name AND uses security phrase) AND at least 2 static and 2 non-static questions were asked. Otherwise, the score is 0 (auto-fail)." },
                        staticQuestionsAsked: { type: Type.INTEGER, description: "The total number of valid static verification questions the agent asked, excluding the client's name and phone number." },
                        nonStaticQuestionsAsked: { type: Type.INTEGER, description: "The total number of valid non-static verification questions the agent asked, excluding phone number." },
                        passedVerification: { type: Type.BOOLEAN, description: "True if the customer ultimately passed the full security verification process." },
                        verificationDetails: { type: Type.STRING, description: "Brief details on the verification process, noting if it was triggered, if name verification was met, and if the required number of static (2) and non-static (2) questions were asked." }
                      },
                      required: ['clientNameVerified', 'verificationScore', 'staticQuestionsAsked', 'nonStaticQuestionsAsked', 'passedVerification', 'verificationDetails']
                  },
                  empathy: {
                    type: Type.OBJECT,
                    properties: {
                      empathyScore: { type: Type.INTEGER, description: "Score from 0-100 on the agent's display of genuine empathy." },
                      suggestedPhrases: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Provide 1-2 examples of specific, empathetic statements the agent could have used that would be appropriate for the customer's sentiment." },
                      sentimentAlignment: { type: Type.STRING, description: "Analysis of whether the agent's tone and language appropriately matched the customer's emotional state throughout the call." }
                    },
                    required: ['empathyScore', 'suggestedPhrases', 'sentimentAlignment']
                  }
              },
              required: ['empathy']
            }
          },
          required: ['corePillars']
        },
        resolution: {
          type: Type.OBJECT,
          properties: {
            issueResolved: { type: Type.BOOLEAN, description: "True if the agent resolved the customer's issue." },
            resolutionLanguage: { type: Type.STRING, description: "The specific phrase or language used by the customer confirming resolution. Null if not resolved." },
            reasonCategory: { type: Type.STRING, description: "A short, 3-4 word category for the reason why the issue was or was not resolved. This is used for charting. Examples: 'Information Provided', 'Transaction Completed', 'Escalated to Specialist'." },
            reasonDetail: { type: Type.STRING, description: "A concise but specific explanation for why the issue was or was not resolved. If not resolved, this reason is CRITICAL." }
          },
          required: ['issueResolved', 'resolutionLanguage', 'reasonCategory', 'reasonDetail']
        },
        understandabilityIssues: {
          type: Type.OBJECT,
          description: "Analysis of any issues the customer had understanding the agent.",
          properties: {
            notUnderstandingInfo: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            },
            audioVolume: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            },
            clarityOfSpeech: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            }
          },
          required: ['notUnderstandingInfo', 'audioVolume', 'clarityOfSpeech']
        },
        securityVerificationAsked: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "An array of strings, where each string is a security verification question asked by the agent, in the sequence they were asked."
        },
        overallFindings: {
          type: Type.OBJECT,
          properties: {
            opportunities: { type: Type.STRING, description: "Areas of opportunity for the agent's improvement based on the call, specifically related to the core pillars for the banking campaign." },
            recommendations: { type: Type.STRING, description: "Specific recommendations to help the agent improve performance on the core pillars for the banking campaign." },
          },
          required: ['opportunities', 'recommendations']
        },
        agentBehaviorComplaint: {
          type: Type.OBJECT,
          properties: {
            detected: { type: Type.BOOLEAN },
            customerComplaintQuote: { type: Type.STRING }
          },
          required: ['detected', 'customerComplaintQuote']
        },
        agentCommendation: {
          type: Type.OBJECT,
          description: "Detects if the customer explicitly praises the agent for exceptional service. IGNORE simple polite phrases like 'thank you' or simple numerical ratings like '10 out of 10' or just the number '10'. FOCUS on genuine, specific, and strong praise such as 'you are phenomenal' or 'best support I have ever received'.",
          properties: {
            detected: { type: Type.BOOLEAN },
            customerPraiseQuote: { type: Type.STRING }
          },
          required: ['detected', 'customerPraiseQuote']
        }
      },
      required: ['callDetails', 'summary', 'callType', 'rootCause', 'customerSentiment', 'holdOrSilenceCount', 'agentPerformance', 'resolution', 'understandabilityIssues', 'securityVerificationAsked', 'overallFindings', 'agentBehaviorComplaint', 'agentCommendation']
    };

    const campaignInstructions = `This transcript is for the "Banking" campaign. The ABSOLUTE PRIORITY for this analysis is **Security and Customer Experience**. Evaluate the agent's adherence to the strict, multi-step security procedure (Account Verification) and their ability to build rapport and show empathy. The 'accountVerification.verificationScore' is an auto-fail (0) if the client's name is not verified, or if the 2 static + 2 non-static question requirement is not met.`;
    const promptBody = `Your primary mission is to evaluate the following call transcript based on the campaign's core pillars.

**CAMPAIGN DIRECTIVE: ${campaignInstructions}**

Key Instructions:
1.  **Initial Call Assessment:** First, determine if the call requires the agent to access the client's account ('Account-Specific Inquiry') or not ('General Inquiry').
    *   **Use this key heuristic for determination:** If an agent asks for the client's name but does NOT use a security phrase (e.g., "for security purposes") and does NOT ask any further static or non-static questions, this is a strong indicator of a **General Inquiry**. Classify it as such. This behavior suggests the agent is personalizing the call without needing to access sensitive data.
    *   **Account-Specific Inquiries:** Involve actions like balance checks, transaction history, reporting a card. These REQUIRE security verification.
    *   **General Inquiries:** Involve topics like website navigation, branch locations, general product questions. These DO NOT require security verification.
2.  **Account Verification Analysis (Conditional):**
    *   **If the call is a General Inquiry:** You MUST OMIT the entire \`accountVerification\` object from your JSON output. This pillar is not applicable.
    *   **If the call is an Account-Specific Inquiry:** You MUST evaluate this pillar. The verification process is only considered formally "triggered" if BOTH of the following conditions are met: (1) The agent asks for the client's name, AND (2) the agent uses phrases like "for security verification," "for security purposes," or similar explicit statements about security before asking other questions. If both conditions are not met, the process was not properly initiated, and the score should be 0.
    *   **Scoring Logic:** The \`verificationScore\` is 100 ONLY IF the process was triggered (as defined above), AND at least 2 static questions were asked, AND at least 2 non-static questions were asked. Otherwise, the score is 0. Note that asking for the client's name is part of the trigger, not a counted verification question.
    *   **Verification Question Rules:**
        *   **A phone number is NOT a valid verification question** and must not be counted as static or non-static.
        *   **Allowed Static Questions:** Card Expiration Date, Credit Limit, Date of Birth, Home Branch, Mailing Address, Main Cardholder’s Name, Middle name or initials, Mother’s Maiden Name, Name of Beneficiary, Name of Dependent, Name of Signatory, Supplementary Cardholder’s Name, Tax Registration Number.
        *   **Allowed Non-Static Questions:** Agent Code, Cash Advance and Amount Debited, Charge of Service, Date of Claim, Date of Service, Investment booking amount, Investment booking date, Last Merchant, Last Statement, Loan Amount, Owners Address, Owners DOB, Payment Amount, Payment method, Policy Number, Premium Amount, Premium Date Paid, Recent current balance, Recent Debit or Withdrawal, Recent Deposit or Payment, Recent Transactions, Type of Service, User ID. A single request for "two recent transactions" or "2 recent transactions" counts as two non-static questions.
3.  **Show Genuine Empathy:** Look for statements that show the agent understands and cares about the customer's situation. Do not mistake politeness for empathy. Score this from 0-100. Provide 1-2 specific, empathetic phrases they *could have used*.
4.  **Security Verification Asked:** If the verification process was triggered, list the exact security/verification questions the agent asked the customer in sequential order.
5.  **Resolution Reason:** For the 'resolution' object, it is MANDATORY to provide both a short 'reasonCategory' and a clear 'reasonDetail' explaining *why* the issue was or was not resolved.
6.  **Overall Findings (Opportunities & Recommendations):**
    *   **Primary Focus on Customer Experience:** The main goal of feedback is to improve the overall customer experience. Prioritize how the agent can build rapport, show empathy, and communicate clearly.
    *   **Conditional Verification Feedback:** Only provide feedback on the security verification process if the \`accountVerification\` pillar was applicable AND its score is less than 100.
    *   **If Verification is Not Applicable:** If the \`accountVerification\` pillar was omitted (General Inquiry), your feedback MUST NOT mention verification. Focus entirely on other performance areas like empathy, clarity, or missed opportunities.`;

    prompt = `You are an expert call center quality assurance analyst for the banking industry. Provide a detailed analysis in JSON format based on the provided schema.

${promptBody}

Transcript:
---
${transcript}
---`;

  } else { // Default to 'internet_cable' campaign
    const callTypeSchema = {
        type: Type.STRING,
        description: `Categorize the call into one of the following predefined categories for Internet & Cable. Choose the most relevant category. For example, if the customer mentions 'Eero' or 'wifi', it falls under 'Internet Service Inquiry'. If they mention 'TV not working', it's 'Cable'. If they mention 'TiVo', it's 'TiVo Cable'.
Allowed categories:
- Internet Service Inquiry
- Cable
- Technician Inquiry
- Equipment Activation
- TiVo Cable
- Service Interruptions
- Email Issues
- Home phone Support
- My Account Inquiries
- Unsupported EL Inquiries
- Streaming App
- Bill Adjustments Inquiries
- Maestro Inquiry
- Mobile Inquiries`
    };

    schema = {
      type: Type.OBJECT,
      properties: {
        callDetails: {
          type: Type.OBJECT,
          description: "Key details about the call extracted from the transcript. If a detail is not present, provide a reasonable default like 'N/A' or a placeholder.",
          properties: {
            agentName: { type: Type.STRING, description: "The name of the call center agent." },
            callId: { type: Type.STRING, description: "The unique identifier for the call." },
            callDuration: { type: Type.STRING, description: "The total duration of the call in MM:SS format." },
            callDateTime: { type: Type.STRING, description: "The date and time the call took place, in ISO 8601 format." },
          },
          required: ['agentName', 'callId', 'callDuration', 'callDateTime']
        },
        summary: { type: Type.STRING, description: "A brief summary of the entire call." },
        callType: callTypeSchema,
        rootCause: { type: Type.STRING, description: "The underlying reason for the customer's call after investigation." },
        customerSentiment: {
          type: Type.OBJECT,
          description: "Analysis of the customer's sentiment throughout the call, based on their statements only (not the agent's). The sum of percentages should be close to 100.",
          properties: {
            positivePercentage: { type: Type.NUMBER, description: "The percentage of the customer's statements that were positive. An integer between 0 and 100." },
            negativePercentage: { type: Type.NUMBER, description: "The percentage of the customer's statements that were negative. An integer between 0 and 100." },
            positiveCount: { type: Type.INTEGER, description: "The total count of distinct positive statements made by the customer." },
            negativeCount: { type: Type.INTEGER, description: "The total count of distinct negative statements made by the customer." },
          },
          required: ['positivePercentage', 'negativePercentage', 'positiveCount', 'negativeCount']
        },
        holdOrSilenceCount: { type: Type.INTEGER, description: "The number of times the agent placed the customer on hold or there were significant periods of silence." },
        agentPerformance: {
          type: Type.OBJECT,
          properties: {
            corePillars: {
              type: Type.OBJECT,
              description: "Detailed analysis of the agent's performance based on the core pillars of service for the specified campaign.",
              properties: {
                  procedureFlow: {
                      type: Type.OBJECT,
                      properties: {
                        adherenceScore: { type: Type.INTEGER, description: "Score from 0-100 on how well the agent followed the required procedure." },
                        keySteps: {
                          type: Type.ARRAY,
                          description: "A list of key procedural steps and whether they were completed.",
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              stepName: { type: Type.STRING, description: "Name of the procedural step (e.g., 'Greeting & Branding', 'Customer Verification', 'Troubleshooting', 'Proper Closing')." },
                              completed: { type: Type.BOOLEAN, description: "True if the agent completed this step correctly." },
                              details: { type: Type.STRING, description: "Brief details on how the agent performed the step, or why it was missed." }
                            },
                            required: ['stepName', 'completed', 'details']
                          }
                        },
                        deviations: { type: Type.ARRAY, items: { type: Type.STRING }, description: "List of specific steps missed or where the agent significantly deviated from the expected flow." },
                        efficiencyGains: { type: Type.STRING, description: "Analysis of how following (or not following) the procedure impacted call time and efficiency. E.g., 'Following the flow led to a quick resolution in under 5 minutes.'" }
                      },
                      required: ['adherenceScore', 'keySteps', 'deviations', 'efficiencyGains']
                    },
                    ownership: {
                      type: Type.OBJECT,
                      properties: {
                        ownershipScore: { type: Type.INTEGER, description: "Score from 0-100 on how well the agent took ownership of the customer's issue." },
                        suggestedPhrases: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Provide 1-2 examples of specific, stronger phrases the agent could have used to take ownership." },
                        missedOpportunities: { type: Type.STRING, description: "Note any clear opportunities the agent missed to take ownership or provide a better experience." }
                      },
                      required: ['ownershipScore', 'suggestedPhrases', 'missedOpportunities']
                    },
                    empathy: {
                      type: Type.OBJECT,
                      properties: {
                        empathyScore: { type: Type.INTEGER, description: "Score from 0-100 on the agent's display of genuine empathy." },
                        suggestedPhrases: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Provide 1-2 examples of specific, empathetic statements the agent could have used that would be appropriate for the customer's sentiment." },
                        sentimentAlignment: { type: Type.STRING, description: "Analysis of whether the agent's tone and language appropriately matched the customer's emotional state throughout the call." }
                      },
                      required: ['empathyScore', 'suggestedPhrases', 'sentimentAlignment']
                    }
              },
              required: ['procedureFlow', 'ownership', 'empathy']
            }
          },
          required: ['corePillars']
        },
        resolution: {
          type: Type.OBJECT,
          properties: {
            issueResolved: { type: Type.BOOLEAN, description: "True if the agent resolved the customer's issue." },
            resolutionLanguage: { type: Type.STRING, description: "The specific phrase or language used by the customer confirming resolution. Null if not resolved." },
            reasonCategory: { type: Type.STRING, description: "A short, 3-4 word category for the reason why the issue was or was not resolved. This is used for charting. Examples: 'Technical Fix', 'Billing Corrected', 'Escalated to Tier 2'." },
            reasonDetail: { type: Type.STRING, description: "A concise but specific explanation for why the issue was or was not resolved. If not resolved, this reason is CRITICAL." }
          },
          required: ['issueResolved', 'resolutionLanguage', 'reasonCategory', 'reasonDetail']
        },
        understandabilityIssues: {
          type: Type.OBJECT,
          description: "Analysis of any issues the customer had understanding the agent.",
          properties: {
            notUnderstandingInfo: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            },
            audioVolume: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            },
            clarityOfSpeech: {
              type: Type.OBJECT,
              properties: {
                detected: { type: Type.BOOLEAN },
                samplePhrase: { type: Type.STRING }
              },
              required: ['detected', 'samplePhrase']
            }
          },
          required: ['notUnderstandingInfo', 'audioVolume', 'clarityOfSpeech']
        },
        troubleshootingFlow: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "An array of strings, where each string is a troubleshooting step taken by the agent, in the sequence they were performed."
        },
        overallFindings: {
          type: Type.OBJECT,
          properties: {
            opportunities: { type: Type.STRING, description: "Areas of opportunity for the agent's improvement based on the call." },
            recommendations: { type: Type.STRING, description: "Specific recommendations to help the agent improve performance." },
          },
          required: ['opportunities', 'recommendations']
        },
        agentBehaviorComplaint: {
          type: Type.OBJECT,
          properties: {
            detected: { type: Type.BOOLEAN },
            customerComplaintQuote: { type: Type.STRING }
          },
          required: ['detected', 'customerComplaintQuote']
        },
        agentCommendation: {
          type: Type.OBJECT,
          description: "Detects if the customer explicitly praises the agent for exceptional service. IGNORE simple polite phrases like 'thank you' or simple numerical ratings like '10 out of 10' or just the number '10'. FOCUS on genuine, specific, and strong praise such as 'you are phenomenal' or 'best support I have ever received'.",
          properties: {
            detected: { type: Type.BOOLEAN },
            customerPraiseQuote: { type: Type.STRING }
          },
          required: ['detected', 'customerPraiseQuote']
        },
        isRepeatCall: {
          type: Type.BOOLEAN,
          description: "True if the customer mentions they have called previously about the same issue."
        }
      },
      required: ['callDetails', 'summary', 'callType', 'rootCause', 'customerSentiment', 'holdOrSilenceCount', 'agentPerformance', 'resolution', 'understandabilityIssues', 'troubleshootingFlow', 'overallFindings', 'agentBehaviorComplaint', 'agentCommendation', 'isRepeatCall']
    };

    const campaignInstructions = `This transcript is for the "Internet & Cable" campaign. The priority is **First Call Resolution** and **Technical Accuracy**. Evaluate the agent's adherence to the troubleshooting procedure, their ability to take ownership of the customer's problem, and their use of empathy to manage customer frustration.`;
    const promptBody = `Your primary mission is to evaluate the following call transcript based on the campaign's core pillars.

**CAMPAIGN DIRECTIVE: ${campaignInstructions}**

Key Instructions:
1.  **Follow the Procedure:** The agent must adhere to a specific troubleshooting flow. The 'procedureFlow.adherenceScore' should reflect how closely they followed the expected steps. List any significant 'deviations'.
2.  **Take Ownership:** The agent should sound confident and responsible. Score their 'ownership' from 0-100. Provide 1-2 specific, stronger phrases they *could have used*.
3.  **Show Genuine Empathy:** Look for statements that show the agent understands and cares about the customer's situation. Do not mistake politeness for empathy. Score this from 0-100. Provide 1-2 specific, empathetic phrases they *could have used*.
4.  **Troubleshooting Flow:** List the exact troubleshooting steps the agent took in sequential order.
5.  **Resolution Reason:** For the 'resolution' object, it is MANDATORY to provide both a short 'reasonCategory' and a clear 'reasonDetail' explaining *why* the issue was or was not resolved.
    *   **Unresolved Reason Consolidation:** If the issue is not resolved because a technician is required, you MUST use the single, consistent category 'Technician Required' for the 'resolution.reasonCategory'. Do not use variations like 'Technician Visit', 'Dispatch Tech', 'Escalated to Technician', etc. Consolidate them all.
6.  **Repeat Call:** Determine if the customer has called before about this same issue by looking for phrases like "I've called before," "this is the third time," etc. and set 'isRepeatCall' accordingly.`;
    
    prompt = `You are an expert call center quality assurance analyst for the internet and cable industry. Provide a detailed analysis in JSON format based on the provided schema.

${promptBody}

Transcript:
---
${transcript}
---`;
  }
  
  try {
    const response = await ai.models.generateContent({
        // Using a more capable model for this complex JSON generation task
        model: 'gemini-2.5-pro',
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: schema,
        },
    });

    const jsonString = response.text.trim();
    
    try {
        const result = JSON.parse(jsonString);
        
        // Overwrite the agent name from the model with the one extracted directly from the transcript metadata.
        // This ensures data consistency for the agent's name.
        if (extractedAgentName) {
            result.callDetails.agentName = extractedAgentName;
        }

        return result as AnalysisResult;
    } catch (e) {
        console.error("Failed to parse JSON response from Gemini:", jsonString, e);
        throw new Error("Failed to parse the analysis from AI response. The response was not valid JSON.");
    }

  } catch (error) {
    console.error(`Error analyzing transcript for campaign ${campaign}:`, error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred during analysis.";
    throw new Error(`Failed to get analysis from AI: ${errorMessage}`);
  }
}

export async function maskPiiInTranscript(transcript: string): Promise<string> {
    const ai = getAi();

    const prompt = `
        You are a PII (Personally Identifiable Information) masking service.
        Your task is to analyze the following transcript and replace any PII with appropriate placeholders.
        Maintain the original structure and dialogue of the transcript.
        
        PII to mask includes, but is not limited to:
        - Names (except for common agent names if they are part of the dialogue, like "Agent:")
        - Phone numbers
        - Email addresses
        - Physical addresses
        - Account numbers, credit card numbers, social security numbers, etc.
        - Dates of birth

        Use placeholders like [REDACTED_NAME], [REDACTED_PHONE], [REDACTED_EMAIL], [REDACTED_ADDRESS], [REDACTED_ID], [REDACTED_DOB].
        
        Transcript to process:
        ---
        ${transcript}
        ---
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });
        return response.text;
    } catch (error) {
        console.error("Error masking PII in transcript:", error);
        // In case of an error, return the original transcript to avoid breaking the flow.
        return transcript; 
    }
}

export async function generateHighlights(summary: AnalyticsSummary, campaign: string): Promise<{emoji: string, text: string}[]> {
    const ai = getAi();

    const schema = {
        type: Type.ARRAY,
        items: {
            type: Type.OBJECT,
            properties: {
                emoji: { 
                    type: Type.STRING, 
                    description: "A single, relevant emoji that represents the highlight." 
                },
                text: { 
                    type: Type.STRING, 
                    description: "A concise, insightful highlight (max 2 sentences). Start with 'Insight:' for positive findings or 'Opportunity:' for areas of improvement. Can also include a 'Recommendation:' part."
                }
            },
            required: ['emoji', 'text']
        }
    };

    let prompt: string;

    if (campaign === 'internet_cable') {
        prompt = `
            You are a data analyst for an "Internet & Cable" call center. Based on the following analytics summary, generate 3-4 key highlights.
            
            **CRITICAL INSTRUCTIONS:**
            1.  Your primary focus is **Issue Resolution**. All insights must connect back to why the resolution rate is what it is.
            2.  Correlate the resolution rate with **Troubleshooting effectiveness** (represented by 'Procedure Flow Score'), **Agent Ownership**, and **Empathy**. For example, "A high procedure flow score is leading to better resolution rates." or "Low ownership scores might be contributing to unresolved calls."
            3.  **DO NOT** mention or analyze the 'Verification Score'. This metric is not relevant to this campaign.
            4.  Highlights should be actionable insights, identifying significant trends or areas for improvement.
            5.  For each highlight, provide a relevant emoji and a concise text description.
            
            Analytics Summary:
            ---
            ${JSON.stringify(summary, null, 2)}
            ---
        `;
    } else {
        // Generic prompt for other campaigns like "Banking"
        prompt = `
            You are a data analyst for a call center. Based on the following analytics summary for the "${campaign}" campaign, generate 3-4 key highlights.
            These highlights should be actionable insights, identifying either significant positive trends, key areas for improvement, or important recommendations.
            For each highlight, provide a relevant emoji and a concise text description.
            The text must be insightful and directly based on the provided data.
            
            Analytics Summary:
            ---
            ${JSON.stringify(summary, null, 2)}
            ---
        `;
    }

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: schema,
            },
        });
        const jsonString = response.text.trim();
        return JSON.parse(jsonString);
    } catch (error) {
        console.error("Error generating highlights:", error);
        throw new Error("Could not generate AI highlights from summary data.");
    }
}

export async function generateTranscriptTimestamps(header: string, dialogue: string, duration: number): Promise<WordTimestamp[]> {
    const ai = getAi();

    const schema = {
        type: Type.ARRAY,
        description: "An array of word timestamp objects. The final word's endTime should be less than or equal to the total call duration.",
        items: {
            type: Type.OBJECT,
            properties: {
                word: {
                    type: Type.STRING,
                    description: "A single word from the dialogue."
                },
                startTime: {
                    type: Type.NUMBER,
                    description: "The estimated start time of the word in seconds."
                },
                endTime: {
                    type: Type.NUMBER,
                    description: "The estimated end time of the word in seconds."
                }
            },
            required: ["word", "startTime", "endTime"]
        }
    };
    
    const prompt = `
        You are an expert audio transcription analyst. Your task is to analyze a call transcript dialogue and estimate the start and end time for each word.
        The total duration of the call audio is ${duration.toFixed(2)} seconds.
        
        Analyze the pace and content of the dialogue to make realistic estimations.
        Consider that there might be pauses between speakers or periods of silence, but your primary goal is to map every word in the dialogue to a timestamp within the given duration.
        The timestamps must be sequential, and the \`endTime\` of the last word should not exceed the total duration.
        
        The dialogue to process is below. Do not include the speaker tags (e.g., "Agent:", "Customer:") in the output words.
        
        Dialogue:
        ---
        ${dialogue}
        ---
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: 'application/json',
                responseSchema: schema
            }
        });
        const jsonString = response.text.trim();
        return JSON.parse(jsonString);
    } catch (error) {
        console.error("Error generating transcript timestamps:", error);
        throw new Error("Failed to generate timestamps from AI.");
    }
}