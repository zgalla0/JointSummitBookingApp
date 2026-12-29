import { formatDateDMY } from "./format";
import type { BuddyPerson } from "./buddy-groups";

function formatArrival(person: BuddyPerson): string {
  if (!person.flightArrival || !person.flightArrivalAirline || !person.flightArrivalNumber) {
    return "Flight details not added yet";
  }
  const time = person.flightArrival.toISOString().slice(11, 16);
  return `${person.flightArrivalAirline} ${person.flightArrivalNumber}, arriving ${formatDateDMY(person.flightArrival)} ${time}`;
}

export function buildBuddyGroupEmail(data: {
  members: BuddyPerson[]; // already sorted alphabetically by first name
  slackStarterFirstName: string;
  escalationContact: string; // e.g. "Dani V / Zahra"
}): { subject: string; text: string } {
  const rows = data.members.map((m) => {
    const name = `${m.firstName} ${m.lastName}`;
    return `   • ${name} - ${m.cuestaEmail} - ${formatArrival(m)}`;
  });

  return {
    subject: "Meet your Q1 Summit buddies",
    text: [
      "Hi everyone,",
      "",
      "This is your Q1 Summit in Mexico City buddy group! We wanted to put people together who you may not see or work with day to day, as well as keep everyone accounted for during the trip.",
      "",
      "Your group:",
      ...rows,
      "",
      `Next step: ${data.slackStarterFirstName}, could you start a Slack channel for the group so everyone can say hi and make plans to meet up before the first event?`,
      "",
      "What being a buddy means:",
      "   • At Happy Hour, the All Hands, and Dinner, look out for each other and check that everyone in your group made it.",
      `   • If a buddy isn't at an event and you can't reach them or know where they are, let ${data.escalationContact} know.`,
      "",
      "See you in Mexico City!",
      "Q1 Summit Planning Team",
    ].join("\n"),
  };
}
