import json
from unittest import TestCase
from unittest.mock import Mock, patch

from remotion_lambda.models import (
    ChromiumOptions,
    CustomCredentials,
    OpenGlRenderer,
    OutNameInputObject,
    RenderMediaParams,
    ShouldDownload,
    Webhook,
)
from remotion_lambda.remotionclient import RemotionClient
from remotion_lambda.exception import RemotionInvalidArgumentException


class TestRemotionClient(TestCase):
    def test_overwrite_defaults_to_false_in_v4(self):
        render_params = RenderMediaParams()

        self.assertFalse(render_params.serialize_params()['overwrite'])
        self.assertFalse(render_params.serialize_params()['enableCancellation'])

    def test_enable_cancellation_is_serialized(self):
        render_params = RenderMediaParams(enable_cancellation=True)

        self.assertTrue(render_params.serialize_params()['enableCancellation'])

    def test_cancel_render_on_lambda(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        s3_client = Mock()
        s3_client.get_object.return_value = {
            'Body': Mock(read=Mock(return_value=b'{"cancellationEnabled": true}'))
        }
        client._create_s3_client = Mock(return_value=s3_client)

        client.cancel_render_on_lambda('render-id', 'remotionlambda-test')

        s3_client.get_object.assert_called_once_with(
            Bucket='remotionlambda-test', Key='renders/render-id/progress.json'
        )
        put_input = s3_client.put_object.call_args.kwargs
        self.assertEqual(put_input['Key'], 'renders/render-id/cancel.json')
        self.assertGreater(json.loads(put_input['Body'])['cancelledAt'], 0)

    def test_cancel_render_requires_opt_in(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        s3_client = Mock()
        s3_client.get_object.return_value = {'Body': Mock(read=Mock(return_value=b'{}'))}
        client._create_s3_client = Mock(return_value=s3_client)

        with self.assertRaisesRegex(
            RemotionInvalidArgumentException, 'enableCancellation: true'
        ):
            client.cancel_render_on_lambda('render-id', 'remotionlambda-test')

        s3_client.put_object.assert_not_called()

    def test_chromium_options_are_serialized_in_camel_case(self):
        render_params = RenderMediaParams(
            composition="C",
            chromium_options=ChromiumOptions(
                ignore_certificate_errors=True,
                disable_web_security=True,
                gl=OpenGlRenderer.SWANGLE,
            ),
        )

        chromium_options = render_params.serialize_params()['chromiumOptions']

        self.assertEqual(chromium_options['ignoreCertificateErrors'], True)
        self.assertEqual(chromium_options['disableWebSecurity'], True)
        self.assertEqual(chromium_options['gl'], OpenGlRenderer.SWANGLE)
        self.assertNotIn('ignore_certificate_errors', chromium_options)
        self.assertNotIn('disable_web_security', chromium_options)
        # Options that were not set are left out so Lambda keeps its defaults.
        self.assertNotIn('userAgent', chromium_options)
        self.assertNotIn('headless', chromium_options)

    def test_chromium_options_dict_is_passed_through(self):
        render_params = RenderMediaParams(
            composition="C", chromium_options={'disableWebSecurity': True}
        )

        self.assertEqual(
            render_params.serialize_params()['chromiumOptions'],
            {'disableWebSecurity': True},
        )

    def test_chromium_options_default_to_an_empty_dict(self):
        render_params = RenderMediaParams(composition="C")

        self.assertEqual(render_params.serialize_params()['chromiumOptions'], {})

    def test_chromium_options_reach_the_payload_in_camel_case(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        payload = client.construct_render_request(
            render_params=RenderMediaParams(
                composition="C",
                chromium_options=ChromiumOptions(disable_web_security=True),
            ),
            render_type="video-or-audio",
        )

        self.assertEqual(
            json.loads(payload)['chromiumOptions'], {'disableWebSecurity': True}
        )

    def test_out_name_object_is_serialized_in_camel_case(self):
        render_params = RenderMediaParams(
            composition="C",
            out_name=OutNameInputObject(
                bucketName="my-bucket",
                key="out.mp4",
                s3_output_provider=CustomCredentials(
                    endpoint="https://example.r2.cloudflarestorage.com",
                    access_key_id="KEY",
                    secret_access_key="SECRET",
                ),
            ),
        )

        out_name = render_params.serialize_params()['outName']

        self.assertEqual(out_name['bucketName'], 'my-bucket')
        self.assertEqual(out_name['key'], 'out.mp4')
        self.assertEqual(
            out_name['s3OutputProvider'],
            {
                'accessKeyId': 'KEY',
                'secretAccessKey': 'SECRET',
                'region': None,
                'endpoint': 'https://example.r2.cloudflarestorage.com',
            },
        )
        self.assertNotIn('s3_output_provider', out_name)

    def test_out_name_string_is_passed_through(self):
        render_params = RenderMediaParams(
            composition="C", out_name="out/hello.mp4"
        )

        self.assertEqual(
            render_params.serialize_params()['outName'], "out/hello.mp4"
        )

    def test_out_name_object_reaches_the_payload_with_s3_output_provider(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        payload = client.construct_render_request(
            render_params=RenderMediaParams(
                composition="C",
                out_name=OutNameInputObject(
                    bucketName="my-bucket",
                    key="out.mp4",
                    s3_output_provider=CustomCredentials(
                        endpoint="https://example.r2.cloudflarestorage.com",
                        access_key_id="KEY",
                        secret_access_key="SECRET",
                    ),
                ),
            ),
            render_type="video-or-audio",
        )

        out_name = json.loads(payload)['outName']

        self.assertEqual(out_name['s3OutputProvider']['accessKeyId'], 'KEY')
        self.assertNotIn('s3_output_provider', out_name)

    @patch('remotion_lambda.models.VERSION', '5.0.0')
    def test_overwrite_defaults_to_true_in_v5(self):
        render_params = RenderMediaParams()

        self.assertTrue(render_params.serialize_params()['overwrite'])

    @patch('remotion_lambda.models.VERSION', '5.0.0')
    def test_explicit_false_overwrite_is_preserved_in_v5(self):
        render_params = RenderMediaParams(overwrite=False)

        self.assertFalse(render_params.serialize_params()['overwrite'])

    def test_remotion_construct_request(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        render_params = RenderMediaParams(
            composition="react-svg",
            input_props={'hi': 'there'},
            metadata={"Author": "Lunar"},
            download_behavior=ShouldDownload(type="download", fileName="hi"),
            webhook=Webhook(
                url="https://example.com", secret="abc", customData=dict(hi="there")
            ),
        )

        self.assertEqual(client.region, "us-east-1")
        self.assertIsNotNone(render_params)
        self.assertIsNotNone(render_params.input_props)
        print(
            "REMOTION_PAYLOAD:"
            + client.construct_render_request(
                render_params=render_params, render_type="video-or-audio"
            )
        )

    def test_remotion_construct_request_illegal_argument(self):
       with self.assertRaises(RemotionInvalidArgumentException):
        client = RemotionClient(
            region="us-east-1", serve_url="", function_name=""
        )
