import { useEffect, useRef, useState, MutableRefObject } from "react";
import { Client } from "@stomp/stompjs";
import { getBaseUrl } from "../services/apiClient";
import { CollabSocketHandlers, createCollabClient } from "../utils/collabSocketClient";

export const TOKEN_DESTINATION = "/app/session/token";

export function useCollabSocket(
  active: boolean,
  identity: string,
  token: string | null | undefined,
  handlers: CollabSocketHandlers,
): MutableRefObject<Client | null> {
  const clientRef = useRef<Client | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const gaveUpRef = useRef(false);
  const [revival, setRevival] = useState(0);

  useEffect(() => {
    if (!token) {
      return;
    }
    if (gaveUpRef.current) {
      gaveUpRef.current = false;
      setRevival((count) => count + 1);
      return;
    }
    const client = clientRef.current;
    if (client?.connected) {
      client.publish({ destination: TOKEN_DESTINATION, headers: { Authorization: `Bearer ${token}` } });
    }
  }, [token]);

  useEffect(() => {
    if (!active) {
      return;
    }
    gaveUpRef.current = false;
    const url = `${(getBaseUrl() || window.location.origin).replace(/\/$/, "")}/ws`;
    const { client, stop } = createCollabClient(url, () => ({
      ...handlersRef.current,
      onGiveUp: (code) => {
        gaveUpRef.current = true;
        handlersRef.current.onGiveUp(code);
      },
    }));
    clientRef.current = client;
    client.activate();
    return () => {
      stop();
      clientRef.current = null;
    };
  }, [active, identity, revival]);

  return clientRef;
}
