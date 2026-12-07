import app from "../../config/firebase.config.js";
import { getMessaging } from "firebase-admin/messaging";

type MessageData = { title: string; body: string };

interface IMessagePayload {
  token: string;
  data: MessageData;
}

class NotificationService {
  private messaging = getMessaging(app);

  sendToDevice({ token, data }: IMessagePayload) {
    return this.messaging.send({ token, data });
  }

  sendToMultipleDevices(tokens: string[], data: MessageData) {
    return this.messaging.sendEachForMulticast({ tokens, data });
  }

  sendMultipleMessagesToSameDevice(token: string, data: MessageData[]) {
    return this.messaging.sendEach(data.map((d) => ({ token, data: d })));
  }
}

export default NotificationService;