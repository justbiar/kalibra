import { Suspense } from "react";
import { ProfileForm } from "./ProfileForm";

export default function ProfilePage() {
  return (
    <Suspense>
      <ProfileForm />
    </Suspense>
  );
}
