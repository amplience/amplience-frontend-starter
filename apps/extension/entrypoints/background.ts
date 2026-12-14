const BADGE_OFF = { text: 'OFF', color: '#6b6b6b' }
const BADGE_ON = { text: 'ON', color: '#1a7f37' }

type DetectedMessage = { type: 'ql-detected'; detected: boolean }

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void chrome.action.setBadgeText({ text: BADGE_OFF.text })
    void chrome.action.setBadgeBackgroundColor({ color: BADGE_OFF.color })
  })

  // Per-tab badge, driven by the content script's bridge-marker check.
  chrome.runtime.onMessage.addListener((message: DetectedMessage, sender) => {
    const tabId = sender.tab?.id
    if (message.type !== 'ql-detected' || tabId == null) return
    const badge = message.detected ? BADGE_ON : BADGE_OFF
    void chrome.action.setBadgeText({ tabId, text: badge.text })
    void chrome.action.setBadgeBackgroundColor({ tabId, color: badge.color })
  })
})
