import 'package:edunova/data.dart';
import 'package:edunova/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('rupees uses Indian grouping and paise', () {
    expect(rupees(650000), '₹6,500');
    expect(rupees(54600000), '₹5,46,000');
    expect(rupees(1250), '₹12.50');
  });

  test('child initials', () {
    expect(const Child(id: 'x', name: 'Aarav Sharma', className: '5 B').initials, 'AS');
  });
}
