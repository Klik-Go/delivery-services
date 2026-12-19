import { defineProject } from "vitest/config";

/** Pure helpers behind the demo and admin scripts (the scripts themselves run against Supabase). */
export default defineProject({
  test: {
    name: "scripts",
    include: ["**/*.test.ts"],
    environment: "node",
  },
});
