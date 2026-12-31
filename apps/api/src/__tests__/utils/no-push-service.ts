/** Addresses that are no https address of a push service in the list. */
export const OUTSIDE_THE_LIST = [
  "https://push.example.com/device",
  "http://fcm.googleapis.com/fcm/send/device",
  "https://fcm.googleapis.com:8443/fcm/send/device",
  "https://fcm.googleapis.com.example.com/device",
  "https://notpush.apple.com/device",
  "https://push.example.com/?at=fcm.googleapis.com",
  "https://fcm.googleapis.com@push.example.com/device",
];
