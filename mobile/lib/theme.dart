import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// EduNova brand: Himalayan Blue, friendly and bright.
class Brand {
  static const snow = Color(0xFFF7F9FC);
  static const indigo = Color(0xFF2E3A8C);
  static const indigoDark = Color(0xFF25307A);
  static const indigo50 = Color(0xFFECEEFB);
  static const ink = Color(0xFF1E2430);
  static const slate = Color(0xFF5A6275);
  static const line = Color(0xFFE2E6EF);
  static const saffron = Color(0xFFF28C28);
  static const saffron50 = Color(0xFFFFF2E5);
  static const saffronInk = Color(0xFFA3520A);
  static const leaf = Color(0xFF1E8E5A);
  static const leaf50 = Color(0xFFE6F5EE);
  static const rose = Color(0xFFC93B3B);
  static const rose50 = Color(0xFFFDECEC);
}

/// A heading style in the right font for [code]'s script, whatever the app
/// language is (the language picker shows every script at once).
TextStyle scriptHeading(String code, TextStyle s) => switch (code) {
      'bn' => GoogleFonts.balooDa2(textStyle: s),
      'hi' || 'ne' => GoogleFonts.notoSansDevanagari(textStyle: s),
      _ => GoogleFonts.baloo2(textStyle: s),
    };

/// Headings use Baloo (Baloo Da 2 for Bengali so the script matches the brand),
/// body uses Noto Sans for the script in use.
ThemeData buildTheme(Locale locale) {
  final bengali = locale.languageCode == 'bn';
  final devanagari = locale.languageCode == 'hi' || locale.languageCode == 'ne';

  TextStyle head(TextStyle s) => bengali ? GoogleFonts.balooDa2(textStyle: s) : GoogleFonts.baloo2(textStyle: s);
  TextTheme body(TextTheme t) => bengali
      ? GoogleFonts.notoSansBengaliTextTheme(t)
      : devanagari
          ? GoogleFonts.notoSansDevanagariTextTheme(t)
          : GoogleFonts.notoSansTextTheme(t);

  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      seedColor: Brand.indigo,
      primary: Brand.indigo,
      secondary: Brand.saffron,
      surface: Colors.white,
      error: Brand.rose,
    ),
    scaffoldBackgroundColor: Brand.snow,
  );

  final text = body(base.textTheme).apply(bodyColor: Brand.ink, displayColor: Brand.ink);
  final withHeads = text.copyWith(
    displaySmall: head(text.displaySmall!.copyWith(fontWeight: FontWeight.w800, height: 1.05)),
    headlineMedium: head(text.headlineMedium!.copyWith(fontWeight: FontWeight.w800, height: 1.1)),
    headlineSmall: head(text.headlineSmall!.copyWith(fontWeight: FontWeight.w700)),
    titleLarge: head(text.titleLarge!.copyWith(fontWeight: FontWeight.w700)),
    titleMedium: text.titleMedium!.copyWith(fontWeight: FontWeight.w600),
  );

  return base.copyWith(
    textTheme: withHeads,
    appBarTheme: AppBarTheme(
      backgroundColor: Brand.snow,
      foregroundColor: Brand.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      titleTextStyle: withHeads.titleLarge,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Brand.indigo,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(54),
        shape: const StadiumBorder(),
        textStyle: withHeads.titleMedium!.copyWith(fontSize: 17),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Brand.indigo,
        minimumSize: const Size.fromHeight(54),
        shape: const StadiumBorder(),
        side: const BorderSide(color: Color(0xFFC9CFEE), width: 2),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 18),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Brand.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Brand.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Brand.indigo, width: 2)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: Brand.indigo50,
      height: 72,
      labelTextStyle: WidgetStatePropertyAll(withHeads.labelMedium!.copyWith(fontWeight: FontWeight.w600)),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
  );
}
