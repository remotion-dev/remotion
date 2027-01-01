import json
from unittest import TestCase

from remotion_lambda.models import (
    ChromiumOptions,
    CustomCredentials,
    OpenGlRenderer,
    OutNameInputObject,
    RenderStillParams,
)
from remotion_lambda.remotionclient import RemotionClient


class TestRemotionClient(TestCase):
    def test_force_bucket_name_is_serialized_as_bucket_name(self):
        render_still_params = RenderStillParams(
            composition="still-helloworld",
            force_bucket_name="remotionlambda-useast1-testbucket",
        )

        serialized_params = render_still_params.serialize_params()

        self.assertEqual(
            serialized_params['bucketName'], 'remotionlambda-useast1-testbucket'
        )
        self.assertNotIn('forceBucketName', serialized_params)

    def test_chromium_options_are_serialized_in_camel_case(self):
        render_still_params = RenderStillParams(
            composition="C",
            chromium_options=ChromiumOptions(
                ignore_certificate_errors=True,
                user_agent="remotion-test",
                gl=OpenGlRenderer.ANGLE,
            ),
        )

        chromium_options = render_still_params.serialize_params()['chromiumOptions']

        self.assertEqual(chromium_options['ignoreCertificateErrors'], True)
        self.assertEqual(chromium_options['userAgent'], "remotion-test")
        self.assertEqual(chromium_options['gl'], OpenGlRenderer.ANGLE)
        self.assertNotIn('ignore_certificate_errors', chromium_options)
        self.assertNotIn('user_agent', chromium_options)

    def test_chromium_options_default_to_an_empty_dict(self):
        render_still_params = RenderStillParams(composition="C")

        self.assertEqual(
            render_still_params.serialize_params()['chromiumOptions'], {}
        )

    def test_chromium_options_reach_the_payload_in_camel_case(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        payload = client.construct_render_request(
            render_params=RenderStillParams(
                composition="C",
                chromium_options=ChromiumOptions(user_agent="remotion-test"),
            ),
            render_type="still",
        )

        self.assertEqual(
            json.loads(payload)['chromiumOptions'], {'userAgent': "remotion-test"}
        )

    def test_out_name_object_is_serialized_in_camel_case(self):
        render_still_params = RenderStillParams(
            composition="C",
            out_name=OutNameInputObject(
                bucketName="my-bucket",
                key="still.png",
                s3_output_provider=CustomCredentials(
                    endpoint="https://example.r2.cloudflarestorage.com",
                    access_key_id="KEY",
                    secret_access_key="SECRET",
                ),
            ),
        )

        out_name = render_still_params.serialize_params()['outName']

        self.assertEqual(out_name['bucketName'], 'my-bucket')
        self.assertEqual(out_name['key'], 'still.png')
        self.assertEqual(out_name['s3OutputProvider']['accessKeyId'], 'KEY')
        self.assertEqual(out_name['s3OutputProvider']['secretAccessKey'], 'SECRET')
        self.assertNotIn('s3_output_provider', out_name)

    def test_out_name_object_reaches_the_payload_with_s3_output_provider(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        payload = client.construct_render_request(
            render_params=RenderStillParams(
                composition="C",
                out_name=OutNameInputObject(
                    bucketName="my-bucket",
                    key="still.png",
                    s3_output_provider=CustomCredentials(
                        endpoint="https://example.r2.cloudflarestorage.com",
                        access_key_id="KEY",
                        secret_access_key="SECRET",
                    ),
                ),
            ),
            render_type="still",
        )

        out_name = json.loads(payload)['outName']

        self.assertEqual(out_name['s3OutputProvider']['accessKeyId'], 'KEY')
        self.assertNotIn('s3_output_provider', out_name)

    def test_remotion_construct_request(self):
        client = RemotionClient(
            region="us-east-1", serve_url="testbed", function_name="remotion-render"
        )
        render_still_params = RenderStillParams(
            composition="still-helloworld",
            input_props={'message': 'Hello from props!'},
        )

        self.assertEqual(client.region, "us-east-1")
        self.assertIsNotNone(render_still_params)
        self.assertIsNotNone(render_still_params.input_props)
        print(
            "REMOTION_PAYLOAD:"
            + client.construct_render_request(
                render_params=render_still_params, render_type='still'
            )
        )
