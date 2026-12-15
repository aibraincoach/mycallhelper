import { Suspense } from "react";
import { CallScreen } from "./CallScreen";

export default function CallPage() {
  return (
    <Suspense fallback={null}>
      <CallScreen />
    </Suspense>
  );
}
