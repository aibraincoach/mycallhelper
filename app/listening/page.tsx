import { Suspense } from "react";
import { ListeningScreen } from "./ListeningScreen";

export default function ListeningPage() {
  return (
    <Suspense fallback={null}>
      <ListeningScreen />
    </Suspense>
  );
}
