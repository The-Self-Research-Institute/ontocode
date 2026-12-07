import type { Client } from "@stomp/stompjs";
import { attachHealthSocket, detachHealthSocket, HEALTH_TOPIC_PREFIX } from "./healthReportTopic";
import { attachReasoningSocket, detachReasoningSocket, REASONING_TOPIC_PREFIX } from "./reasoningJobTopic";

const subscribeJson = (client: Client, destination: string, onMessage: (payload: any) => void) => {
  const sub = client.subscribe(destination, (msg) => {
    try {
      onMessage(JSON.parse(msg.body));
    } catch (e) {
      console.error(`[CollaborationContext] ${destination} parse error:`, e);
    }
  });
  return () => sub.unsubscribe();
};

export function attachLiveJobTopics(client: Client): void {
  attachReasoningSocket((jobId, onMessage) => subscribeJson(client, `${REASONING_TOPIC_PREFIX}${jobId}`, onMessage));
  attachHealthSocket((projectId, onMessage) => subscribeJson(client, `${HEALTH_TOPIC_PREFIX}${projectId}`, onMessage));
}

export function detachLiveJobTopics(): void {
  detachReasoningSocket();
  detachHealthSocket();
}
