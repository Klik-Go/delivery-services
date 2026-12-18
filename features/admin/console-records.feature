@auth @ops
Feature: Admins and coordinators keep the console's records
  The console lists orders, sales, riders, merchants and payouts with tabs, search and CSV
  downloads (admin canvas "Orders", "Sales", "Riders", "Merchants", "Payouts"; docs/BUSINESS.md
  §9.2.4). Nothing is ever deleted: an order is cancelled, a store or rider is suspended, a
  ledger adjustment is reversed and a payout is put on hold, each with a reason in the activity
  log. Coordinators see only their own areas; sales and payouts are platform-wide, so only
  admins open those.

  Background:
    Given a signed-in customer delivering to Ayala Avenue, Makati
    And they ordered 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"

  Scenario: An admin finds the order in the Orders list and downloads the tab
    Given an admin is signed in
    When the admin searches the Orders list for the order's code
    Then the Orders list shows the order in "Makati City" for "Kape't Tinapay"
    When the admin downloads the Orders list
    Then the download is a CSV named for today's Manila date

  Scenario: A coordinator's Orders list stays in their area
    Given a coordinator of "San Fernando, Pampanga" is signed in
    When the coordinator searches the Orders list for the order's code
    Then the Orders list is empty

  Scenario: An admin books a credit to a store, then reverses it instead of deleting it
    Given an admin is signed in
    When the admin credits "Kape't Tinapay" ₱150.00 because "Packaging refund for the order"
    Then the Sales adjustments list shows a ₱150.00 credit to "Kape't Tinapay"
    When the admin reverses the adjustment because "Booked twice"
    Then the Sales adjustments list shows the credit as reversed

  Scenario: Sales and payouts are for admins only
    Given the Makati coordinator is signed in
    When the coordinator opens the Sales list
    Then the request is refused with code "FORBIDDEN"
    When the coordinator opens the Payouts list
    Then the request is refused with code "FORBIDDEN"

  Scenario: An admin corrects a store's listing; a coordinator cannot
    Given an admin is signed in
    When the admin changes the phone of "Kape't Tinapay" to "0917 555 0142" because "Owner's new number"
    Then the Merchants list shows "Kape't Tinapay" with the phone "+639175550142"
    Given the Makati coordinator is signed in
    When the coordinator changes the phone of "Kape't Tinapay" to "0917 555 0199" because "Not mine to change"
    Then the request is refused with code "FORBIDDEN"
