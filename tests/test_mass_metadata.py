import hashlib
from pathlib import Path
import unittest

from spacecad.native import cached_mass_records, import_sldprt
import test_native as fixtures


VALUES = '0.088900, 0.033605, 0.018015, 0.000337, 0.052789, 2.390743, 0.001652, 0.009349, 0.010326, -0.000000, 0.000000, -0.000065, 1.000000, 0.000000'


def info(values=VALUES, name='SW-MassProp-Config-0'):
    return (f'<info xmlns:vt="urn:types"><propertyNameDictionaryElement name="{name}"/>'
            f'<property name="{name}"><vt:lpstr>{values}</vt:lpstr></property></info>').encode()


class MassMetadataTests(unittest.TestCase):
    def test_preserves_raw_mass_without_assuming_display_units_or_component_assignment(self):
        records, warnings = cached_mass_records(info())
        self.assertEqual(warnings, [])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['mass_value'], 2.390743)
        self.assertEqual(record['value_as_stored'], '2.390743')
        self.assertIsNone(record['units'])
        self.assertTrue(record['requires_review'])
        self.assertEqual(record['scope'], 'part-total')
        self.assertEqual(record['configuration_index'], 0)
        self.assertEqual(len(record['raw_values_as_stored']), 14)
        self.assertNotIn('component_id', record)

    def test_scope_and_multiple_configurations_are_preserved_separately(self):
        first = info().decode().replace('</info>', '')
        second = '<property name="SW-MassProp-Config-3"><v>'+VALUES.replace('2.390743', '8.0')+'</v></property></info>'
        records, warnings = cached_mass_records((first+second).encode(), 'assembly-total')
        self.assertEqual(warnings, [])
        self.assertEqual([r['configuration_index'] for r in records], [0, 3])
        self.assertTrue(all(r['scope'] == 'assembly-total' for r in records))
        self.assertEqual(records[1]['mass_value'], 8)

    def test_unknown_layout_nonfinite_and_invalid_values_are_not_used(self):
        for values in [VALUES+', 1', ','.join(VALUES.split(',')[:13]), VALUES.replace('2.390743', 'NaN'),
                       VALUES.replace('2.390743', '1e999'), VALUES.replace('2.390743', '-2'),
                       VALUES.replace('2.390743', '0'), VALUES.replace('0.000337', '-1'),
                       VALUES.replace('0.001652', '-1'), VALUES.replace('2.390743', '1e13')]:
            with self.subTest(values=values):
                records, warnings = cached_mass_records(info(values))
                self.assertEqual(records, [])
                self.assertTrue(warnings)

    def test_duplicate_malformed_or_excessive_metadata_is_nonfatal(self):
        duplicate = info().decode().replace('</info>', '<property name="SW-MassProp-Config-0"><v>'+VALUES+'</v></property></info>')
        for data in [duplicate.encode(), b'<broken', b'<!DOCTYPE x [<!ENTITY e "x">]><x>&e;</x>',
                     ('<root>'+''.join(f'<property name="SW-MassProp-Config-{i}"/>' for i in range(129))+'</root>').encode()]:
            records, warnings = cached_mass_records(data)
            self.assertEqual(records, [])
            self.assertTrue(warnings)
        self.assertEqual(cached_mass_records(None), ([], []))

    def test_metadata_reads_utf16_and_does_not_scale_by_document_display_units(self):
        xml = info().decode().replace('</info>', '<property name="SW_UnitsMassPropMass"><v>4</v></property></info>')
        records, warnings = cached_mass_records(xml.encode('utf-16'))
        self.assertEqual(warnings, [])
        self.assertEqual(records[0]['mass_value'], 2.390743)
        self.assertIsNone(records[0]['units'])

    def test_part_import_exposes_review_record_without_changing_mass_or_material(self):
        packet = fixtures.container(fixtures.block('Contents/DisplayLists', fixtures.mesh_data()),
                                    fixtures.block('docProps/ISolidWorksInformation.xml', info()))
        model, inspection, _ = fixtures.NativeTests().read(packet)
        self.assertEqual(model['source']['mass_properties'], inspection['mass_properties'])
        self.assertIsNone(model['components'][0]['material']['name'])
        self.assertNotIn('mass_kg', model['components'][0])

    def test_private_part_mass_records_are_read_without_modifying_source(self):
        folder = Path(__file__).resolve().parents[1] / 'CAD Files FOR DEVELOPMENT ONLY'
        checked = 0
        cases = [('Rocket (Model 1).SLDPRT', 'bf15adc1ed9eccfafe8867b313014ed5bb0c88f0a3c317f36bbc8208800c0dd7', 2.390743),
                 ('spacex.SLDPRT', '419cb61ddb2166efdea09e09bf8cd2a9c2f77ebc33d5ae59ff58b0d8a09624bb', 25253.22517311992)]
        for name, digest, value in cases:
            path = folder/name
            if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                continue
            model, inspection, _ = import_sldprt(path)
            checked += 1
            self.assertAlmostEqual(model['source']['mass_properties'][0]['mass_value'], value)
            self.assertIsNone(model['source']['mass_properties'][0]['units'])
            self.assertEqual(model['source']['mass_properties'], inspection['mass_properties'])
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), digest)
        if not checked:
            self.skipTest('Private CAD fixtures are not distributed, or their checksums changed.')


if __name__ == '__main__':
    unittest.main()
