package lambda_go_sdk

import (
	"context"
	"encoding/json"
	"fmt"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/lambda"
)

func invokeRenderLambda(options RemotionOptions, sequenceOptions *RenderFramesOptions) (*RemotionRenderResponse, error) {
	if sequenceOptions != nil {
		if options.ImageFormat == "" {
			options.ImageFormat = "png"
		}
		if options.ImageFormat != "png" && options.ImageFormat != "jpeg" {
			return nil, fmt.Errorf("imageFormat must be \"png\" or \"jpeg\"")
		}
		if sequenceOptions.JpegQuality != nil && options.ImageFormat != "jpeg" {
			return nil, fmt.Errorf("jpegQuality can only be passed with imageFormat: \"jpeg\"")
		}
	}

	awsConfig, configError := awsconfig.LoadDefaultConfig(
		context.Background(),
		awsconfig.WithRegion(options.Region),
	)
	if configError != nil {
		return nil, fmt.Errorf("could not load AWS config: %w", configError)
	}
	svc := lambda.NewFromConfig(awsConfig)

	internalParams, validateError := constructRenderInternals(&options)

	if validateError != nil {
		return nil, validateError
	}

	if sequenceOptions != nil {
		var pattern interface{}
		if sequenceOptions.ImageSequencePattern != "" {
			pattern = sequenceOptions.ImageSequencePattern
		}
		internalParams.Output = map[string]interface{}{
			"type":                 "sequence",
			"outputPrefix":         sequenceOptions.OutputPrefix,
			"imageSequencePattern": pattern,
		}
		internalParams.Codec = nil
		internalParams.Muted = true
		internalParams.FramesPerLambda = sequenceOptions.FramesPerLambda
		if sequenceOptions.MaxRetries != nil {
			internalParams.MaxRetries = *sequenceOptions.MaxRetries
		}
		if sequenceOptions.JpegQuality != nil {
			internalParams.JpegQuality = *sequenceOptions.JpegQuality
		}
		if sequenceOptions.Scale != 0 {
			internalParams.Scale = sequenceOptions.Scale
		}
		if sequenceOptions.ForceBucketName != "" {
			internalParams.BucketName = sequenceOptions.ForceBucketName
		}
	}

	internalParamJsonObject, marshallingError := json.Marshal(internalParams)
	if marshallingError != nil {
		return nil, fmt.Errorf("could not serialize render parameters: %w", marshallingError)
	}

	invocationPayload := &lambda.InvokeInput{
		FunctionName: new(options.FunctionName),
		Payload:      internalParamJsonObject,
	}

	// Invoke Lambda function
	invocationResult, invocationError := svc.Invoke(context.Background(), invocationPayload)

	if invocationError != nil {
		return nil, fmt.Errorf("could not invoke Lambda function %q: %w", options.FunctionName, invocationError)
	}

	// Unmarshal response from Lambda function
	var renderResponseOutput RemotionRenderResponse

	responseMarshallingError := json.Unmarshal(invocationResult.Payload, &renderResponseOutput)

	if responseMarshallingError != nil {
		return nil, fmt.Errorf("could not parse Lambda response: %w", responseMarshallingError)
	}

	if renderResponseOutput.Type == "error" {
		return nil, fmt.Errorf("could not render: %s\n%s", renderResponseOutput.Message, renderResponseOutput.Stack)
	}
	if invocationResult.FunctionError != nil {
		return nil, fmt.Errorf("Lambda render function failed: %s: %s", *invocationResult.FunctionError, renderResponseOutput.ErrorMessage)
	}
	if renderResponseOutput.Type != "success" {
		return nil, fmt.Errorf("unexpected Lambda render response type: %q", renderResponseOutput.Type)
	}

	return &renderResponseOutput, nil
}

func invokeRenderProgressLambda(config RenderConfig) (*RenderProgress, error) {

	awsConfig, configError := awsconfig.LoadDefaultConfig(
		context.Background(),
		awsconfig.WithRegion(config.Region),
	)
	if configError != nil {
		return nil, fmt.Errorf("could not load AWS config: %w", configError)
	}
	svc := lambda.NewFromConfig(awsConfig)

	internalParams, validateError := constructGetProgressInternals(&config)

	if validateError != nil {
		return nil, validateError
	}

	var trackJSON []byte
	for {
		payload, err := json.Marshal(internalParams)
		if err != nil {
			return nil, fmt.Errorf("could not serialize progress parameters: %w", err)
		}

		result, err := svc.Invoke(context.Background(), &lambda.InvokeInput{
			FunctionName: new(config.FunctionName),
			Payload:      payload,
		})
		if err != nil {
			return nil, fmt.Errorf("could not invoke Lambda function %q: %w", config.FunctionName, err)
		}

		var response struct {
			RenderProgress
			Track struct {
				*CaptionTrack
				Base64     []byte `json:"base64"`
				NextOffset *int   `json:"nextOffset"`
			} `json:"captionTrack"`
		}
		if err := json.Unmarshal(result.Payload, &response); err != nil {
			return nil, fmt.Errorf("could not parse Lambda progress response: %w", err)
		}

		progress := response.RenderProgress
		if progress.Type == "error" {
			return nil, fmt.Errorf("could not get render progress: %s\n%s", progress.Message, progress.Stack)
		}
		if result.FunctionError != nil {
			return nil, fmt.Errorf("Lambda progress function failed: %s: %s", *result.FunctionError, progress.ErrorMessage)
		}

		if response.Track.Base64 == nil {
			progress.CaptionTrack = response.Track.CaptionTrack
			return &progress, nil
		}

		trackJSON = append(trackJSON, response.Track.Base64...)
		if response.Track.NextOffset == nil {
			if err := json.Unmarshal(trackJSON, &progress.CaptionTrack); err != nil {
				return nil, fmt.Errorf("could not parse caption track: %w", err)
			}
			return &progress, nil
		}

		internalParams.CaptionTrackOffset = response.Track.NextOffset
	}
}

func invokeGetCompositionsLambda(options *GetCompositionsOptions) (*GetCompositionsResponse, error) {

	awsConfig, configError := awsconfig.LoadDefaultConfig(
		context.Background(),
		awsconfig.WithRegion(options.Region),
	)
	if configError != nil {
		return nil, fmt.Errorf("could not load AWS config: %w", configError)
	}
	svc := lambda.NewFromConfig(awsConfig)

	internalParams, validateError := constructGetCompositionsInternals(options)

	if validateError != nil {
		return nil, validateError
	}

	internalParamsJSON, marshallingError := json.Marshal(internalParams)
	if marshallingError != nil {
		return nil, fmt.Errorf("could not serialize compositions parameters: %w", marshallingError)
	}

	invocationParams := &lambda.InvokeInput{
		FunctionName: new(options.FunctionName),
		Payload:      internalParamsJSON,
	}

	// Invoke Lambda function
	invokeResult, invokeError := svc.Invoke(context.Background(), invocationParams)

	if invokeError != nil {
		return nil, fmt.Errorf("could not invoke Lambda function %q: %w", options.FunctionName, invokeError)
	}

	// Unmarshal response from Lambda function
	var compositionsOutput struct {
		GetCompositionsResponse
		Type         string `json:"type"`
		Message      string `json:"message"`
		Stack        string `json:"stack"`
		ErrorMessage string `json:"errorMessage"`
	}

	resultUnmarshallError := json.Unmarshal(invokeResult.Payload, &compositionsOutput)
	if resultUnmarshallError != nil {
		return nil, fmt.Errorf("could not parse Lambda compositions response: %w", resultUnmarshallError)
	}

	if compositionsOutput.Type == "error" {
		return nil, fmt.Errorf("could not get compositions: %s\n%s", compositionsOutput.Message, compositionsOutput.Stack)
	}
	if invokeResult.FunctionError != nil || compositionsOutput.ErrorMessage != "" {
		return nil, fmt.Errorf("Lambda compositions function failed: %s", compositionsOutput.ErrorMessage)
	}
	if compositionsOutput.Type != "success" {
		return nil, fmt.Errorf("unexpected Lambda compositions response type: %q", compositionsOutput.Type)
	}

	return &compositionsOutput.GetCompositionsResponse, nil
}
