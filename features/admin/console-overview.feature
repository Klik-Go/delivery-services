@auth @ops
Feature: The admin console opens on an overview of the whole operation
  Admins and area coordinators land on a dashboard with live counts, today against the same
  weekday last week, rider supply by area, the newest live orders and what needs a person
  (admin canvas "Dashboard overview"; docs/BUSINESS.md §9.2.4). Coordinators see only their
  areas; payouts and promo codes are platform-wide, so only admins see those.

  Background:
    Given a signed-in customer delivering to Ayala Avenue, Makati
    And they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"

  Scenario: An admin sees the new order on the overview
    Given an admin is signed in
    When the admin opens the console overview
    Then the overview lists the order among the live orders in "Makati City"
    And the overview counts at least 1 live order and 1 order today
    And the overview compares today with the same weekday last week

  Scenario: A coordinator's overview stays in their area
    Given a coordinator of "San Fernando, Pampanga" is signed in
    When the coordinator opens the console overview
    Then the overview does not list the order
    And the overview shows no platform-wide items

  Scenario: Global search finds the order by its code, in the right zone only
    Given the Makati coordinator is signed in
    When the coordinator searches the console for the order's code
    Then the search opens the order's page
    Given a coordinator of "San Fernando, Pampanga" is signed in
    When the coordinator searches the console for the order's code
    Then the search finds nothing

  Scenario: Customers cannot open the overview
    When the customer asks for the console overview
    Then the request is refused with code "FORBIDDEN"
