@auth @support
Feature: Messages to KlikGo support from Get help
  A signed-in customer writes to KlikGo support from inside the app, about one of their orders or
  in general. The KlikGo team sees each message in the console's Support inbox (a coordinator only
  for their own zone), answers by text or call, and marks it done with a note. Each message is
  also copied to the owner's Google Sheet once one is set up (docs/OPEN_QUESTIONS.md Q46).

  Background:
    Given a signed-in customer delivering to Ayala Avenue, Makati

  Scenario: The zone's coordinator answers a message about an order
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    When the customer asks support about the order "One cup of coffee was missing."
    Then the customer's Get help form shows the message as "open"
    Given the Makati coordinator is signed in
    Then the coordinator's support inbox shows the message with the customer's number
    And the message is not in a Google Sheet because none is set up
    When the coordinator marks the support message done with "Called them, refunded one cup"
    Then the customer's Get help form shows the message as "resolved"
    And the audit log records "support.resolve" by the coordinator

  Scenario: A coordinator of another zone does not see the message
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    When the customer asks support about the order "One cup of coffee was missing."
    And a coordinator of "San Fernando, Pampanga" is signed in
    Then the coordinator's support inbox does not show the message

  Scenario: A customer can send only a few messages an hour
    When the customer sends 5 general messages to support
    And the customer asks support in general "Is anyone there? Please call me."
    Then the request is refused with code "RATE_LIMITED"
