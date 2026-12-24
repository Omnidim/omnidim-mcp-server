export interface MergeGroup { description: string; field: string }
export interface MergeMember { tool: string; actions: string[]; passes: boolean }

export const MERGE_GROUPS: Record<string, MergeGroup> = {
  "agentIntegrationActions": {
    "description": "Attach an integration to an agent, detach it, or edit a custom API integration.",
    "field": "action"
  },
  "agentVersionActions": {
    "description": "Publish the agent or one saved version, unpublish it, or rename, delete or restore a saved version.",
    "field": "action"
  },
  "bulkCallActions": {
    "description": "Start, cancel, pause, resume or reschedule a bulk-call campaign, cancel its scheduled retries, or change its auto retry or report variables.",
    "field": "action"
  },
  "agentKnowledgeBaseActions": {
    "description": "Attach knowledge-base files to an agent, or detach them.",
    "field": "action"
  },
  "phoneNumberAgentActions": {
    "description": "Attach a phone number to an agent, or detach it from its agent.",
    "field": "action"
  },
  "listProviders": {
    "description": "List the LLM, speech-to-text or text-to-speech providers your organization can use, or all of them with their voices. `phone_numbers` lists who you can import a phone number from, with the details each one needs.",
    "field": "type"
  },
  "whatsappConversationActions": {
    "description": "Take a conversation from the agent so your team answers, or hand it back to the agent.",
    "field": "action"
  },
  "whatsappNumberActions": {
    "description": "Change a WhatsApp number's settings, or block and unblock contacts on WhatsApp.",
    "field": "action"
  },
  "whatsappCampaignActions": {
    "description": "Launch, pause, resume or cancel a WhatsApp campaign.",
    "field": "action"
  }
};

export const MERGE_MEMBERS: Record<string, MergeMember> = {
  "updateCustomApiIntegration": {
    "tool": "agentIntegrationActions",
    "actions": [
      "update_custom_api"
    ],
    "passes": false
  },
  "attachAgentIntegration": {
    "tool": "agentIntegrationActions",
    "actions": [
      "attach"
    ],
    "passes": false
  },
  "detachAgentIntegration": {
    "tool": "agentIntegrationActions",
    "actions": [
      "detach"
    ],
    "passes": false
  },
  "renameAgentVersion": {
    "tool": "agentVersionActions",
    "actions": [
      "rename"
    ],
    "passes": false
  },
  "deleteAgentVersion": {
    "tool": "agentVersionActions",
    "actions": [
      "delete"
    ],
    "passes": false
  },
  "publishAgent": {
    "tool": "agentVersionActions",
    "actions": [
      "publish_current"
    ],
    "passes": false
  },
  "unpublishAgent": {
    "tool": "agentVersionActions",
    "actions": [
      "unpublish"
    ],
    "passes": false
  },
  "publishAgentVersion": {
    "tool": "agentVersionActions",
    "actions": [
      "publish"
    ],
    "passes": false
  },
  "restoreAgentVersion": {
    "tool": "agentVersionActions",
    "actions": [
      "restore"
    ],
    "passes": false
  },
  "bulkCallActions": {
    "tool": "bulkCallActions",
    "actions": [
      "pause",
      "resume",
      "reschedule"
    ],
    "passes": true
  },
  "cancelBulkCall": {
    "tool": "bulkCallActions",
    "actions": [
      "cancel"
    ],
    "passes": false
  },
  "startBulkCall": {
    "tool": "bulkCallActions",
    "actions": [
      "start"
    ],
    "passes": false
  },
  "cancelBulkCallRetries": {
    "tool": "bulkCallActions",
    "actions": [
      "cancel_retries"
    ],
    "passes": false
  },
  "updateBulkCallAutoRetry": {
    "tool": "bulkCallActions",
    "actions": [
      "update_auto_retry"
    ],
    "passes": false
  },
  "updateBulkCallReportVariables": {
    "tool": "bulkCallActions",
    "actions": [
      "set_report_variables"
    ],
    "passes": false
  },
  "attachKnowledgeBaseFiles": {
    "tool": "agentKnowledgeBaseActions",
    "actions": [
      "attach"
    ],
    "passes": false
  },
  "detachKnowledgeBaseFiles": {
    "tool": "agentKnowledgeBaseActions",
    "actions": [
      "detach"
    ],
    "passes": false
  },
  "attachPhoneNumber": {
    "tool": "phoneNumberAgentActions",
    "actions": [
      "attach"
    ],
    "passes": false
  },
  "detachPhoneNumber": {
    "tool": "phoneNumberAgentActions",
    "actions": [
      "detach"
    ],
    "passes": false
  },
  "listLLMProviders": {
    "tool": "listProviders",
    "actions": [
      "llm"
    ],
    "passes": false
  },
  "listSTTProviders": {
    "tool": "listProviders",
    "actions": [
      "stt"
    ],
    "passes": false
  },
  "listTTSProviders": {
    "tool": "listProviders",
    "actions": [
      "tts"
    ],
    "passes": false
  },
  "listPhoneNumberProviders": {
    "tool": "listProviders",
    "actions": [
      "phone_numbers"
    ],
    "passes": false
  },
  "listAllProviders": {
    "tool": "listProviders",
    "actions": [
      "all"
    ],
    "passes": false
  },
  "takeOverWhatsappConversation": {
    "tool": "whatsappConversationActions",
    "actions": [
      "take_over"
    ],
    "passes": false
  },
  "handBackWhatsappConversation": {
    "tool": "whatsappConversationActions",
    "actions": [
      "hand_back"
    ],
    "passes": false
  },
  "updateWhatsappNumberSettings": {
    "tool": "whatsappNumberActions",
    "actions": [
      "update_settings"
    ],
    "passes": false
  },
  "blockWhatsappContacts": {
    "tool": "whatsappNumberActions",
    "actions": [
      "block"
    ],
    "passes": false
  },
  "unblockWhatsappContacts": {
    "tool": "whatsappNumberActions",
    "actions": [
      "unblock"
    ],
    "passes": false
  },
  "launchWhatsappCampaign": {
    "tool": "whatsappCampaignActions",
    "actions": [
      "launch"
    ],
    "passes": false
  },
  "pauseWhatsappCampaign": {
    "tool": "whatsappCampaignActions",
    "actions": [
      "pause"
    ],
    "passes": false
  },
  "resumeWhatsappCampaign": {
    "tool": "whatsappCampaignActions",
    "actions": [
      "resume"
    ],
    "passes": false
  },
  "cancelWhatsappCampaign": {
    "tool": "whatsappCampaignActions",
    "actions": [
      "cancel"
    ],
    "passes": false
  }
};
