@auth @dispatch @chats
Feature: Order chats and private rider calls
  Once an order is placed the customer can message the store, and once a rider has it they can
  message and call the rider. Only the order's own people take part; calls go through a private
  line so nobody sees anyone's number, and a number typed into a chat is shown masked to the
  other side; chats close 24 hours after the order ends (docs/REDESIGN.md Phase 14.4,
  docs/BUILD_PLAN.md Phase 14.8, docs/BUSINESS.md §9).

  Background:
    Given riders "Rosa Rider" and "Rico Rider" are online near Kape't Tinapay, Rosa the nearest
    And a signed-in customer delivering to Ayala Avenue, Makati

  Scenario: The customer and the store message each other about an order
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    And the owner of "Kape't Tinapay" is signed in
    When the customer messages the store "Less sugar please"
    Then the store's chat for the order shows "Less sugar please" from the customer
    When the owner replies "Noted!"
    Then the customer's Chats tab shows the store chat with 1 unread
    When the customer opens the store chat
    Then the customer's Chats tab shows the store chat with 0 unread

  Scenario: Only the rider on the order can chat with the customer
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    And the owner of "Kape't Tinapay" is signed in
    And the owner accepted the order with a prep time of 15 minutes
    And "Rosa Rider" accepted the offer
    When the customer messages their rider "Please leave it with the guard"
    Then "Rosa Rider" sees "Please leave it with the guard" from the customer
    And "Rico Rider" cannot open the rider chat
    And the owner cannot open the rider chat

  Scenario: A phone number typed into a chat is hidden from the other side
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    And the owner of "Kape't Tinapay" is signed in
    And the owner accepted the order with a prep time of 15 minutes
    And "Rosa Rider" accepted the offer
    When the customer messages their rider "Text me at 0917 123 4567 pag nandito ka na"
    Then "Rosa Rider" sees "Text me at 0917 ••• ••67 pag nandito ka na" from the customer
    And the customer sees their own message "Text me at 0917 123 4567 pag nandito ka na" in the rider chat

  Scenario: A call to the rider never shares a number, and says when calls are not switched on
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    And the owner of "Kape't Tinapay" is signed in
    And the owner accepted the order with a prep time of 15 minutes
    And "Rosa Rider" accepted the offer
    When the customer calls their rider
    Then the request is refused with code "UNAVAILABLE"
    And the call is recorded without a phone number

  Scenario: A chat closes 24 hours after the order is delivered
    Given they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    And the owner of "Kape't Tinapay" is signed in
    And the owner accepted the order with a prep time of 15 minutes
    And "Rosa Rider" accepted the offer
    And the owner marks the order ready
    And "Rosa Rider" picks up the order
    And "Rosa Rider" delivers the order with a photo
    And the order was delivered 25 hours ago
    When the customer messages the store "Thank you!"
    Then the request is refused with code "CONFLICT"
