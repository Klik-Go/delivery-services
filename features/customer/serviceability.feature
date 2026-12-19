@auth
Feature: Where Klik Go delivers
  A pin decides which zone serves an address. Outside every zone, customers can ask us to come to
  them (docs/BUILD_PLAN.md Phase 4, docs/BUSINESS.md §5.5).

  Scenario: A pin in Makati is served by the Makati zone
    When someone checks a pin on Ayala Avenue, Makati
    Then they are told Klik Go delivers there from "Makati City"

  Scenario: A pin outside every zone is invited to join the waitlist
    When someone checks a pin in Kapitolyo, Pasig
    Then they are told "We're not in your area yet — join the waitlist"
    When they join the waitlist as "Ana Reyes" from barangay "Kapitolyo"
    Then their waitlist request is recorded

  Scenario: A signed-in customer saves an address with a landmark and contact number
    Given a customer signed in with a phone code
    When they save "Home" on Ayala Avenue with the landmark "Beside the 7-Eleven" and contact number "0917 000 0103"
    Then "Home" is their default address

  Scenario: An address without a landmark is refused
    Given a customer signed in with a phone code
    When they save an address on Ayala Avenue without a landmark
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario: An empty address form is told which fields to fill in, in plain words
    Given a customer signed in with a phone code
    When they tap "Deliver here" on Ayala Avenue with every detail left blank
    Then the request is refused with code "VALIDATION_FAILED"
    And they are told, field by field:
      | field        | message                                                                      |
      | landmark     | Add a landmark the rider can look for, like a store, church or gate color. |
      | barangay     | Enter your barangay.                                                         |
      | city         | Enter your city or municipality.                                             |
      | contactPhone | Enter a contact number, like 0917 123 4567.                                  |

  Scenario: A short real address is accepted
    Given a customer signed in with a phone code
    When they save "Home" in barangay "7", "Pio" with the landmark "7-11" and contact number "+63 917 000 0103"
    Then "Home" is their default address
